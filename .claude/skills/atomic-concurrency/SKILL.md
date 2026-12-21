---
name: atomic-concurrency
description: Use when writing draft save, publish, rollback or any write that two users or a double-click can trigger at the same time. Gives the exact Mongo patterns used in this repo.
---

# Atomic write patterns (no read-then-write)

## Optimistic save (draft)
```ts
const doc = await Screen.findOneAndUpdate(
  { tenantId, revision: expectedRevision },          // the check IS the filter
  { $set: { rows, updatedBy, updatedAt }, $inc: { revision: 1 } },
  { new: true },
);
if (!doc) throw conflict(await currentRevision(tenantId)); // 409 REVISION_CONFLICT
```
Two parallel saves with the same `expectedRevision`: Mongo applies single-document updates
atomically, so the second filter no longer matches → exactly one 200 and one 409.
The screen document is created once by `ensureScreen` (upsert + unique index on `tenantId`),
so the save path never upserts (an upsert on a stale filter would insert a duplicate).

## Idempotent publish (double-click)
Claim the publish on the screen document in ONE update:
```ts
filter: { tenantId, revision: R, publishedRevision: { $ne: R } }
update: { $set: { publishedRevision: R, liveRollbackOf: null }, $inc: { versionSeq: 1 } }
```
- Winner gets the new `versionSeq` as its version number and inserts the version snapshot
  (unique index `{ tenantId, version }`).
- Loser's filter fails → re-read: `revision !== R` → 409; `publishedRevision === R` →
  `200 { version: versionSeq, created: false }`.

## Rollback
Same claim idea with the sequence as the guard:
`{ tenantId, versionSeq: seqWeRead }` → `$inc: { versionSeq: 1 }, $set: { publishedRevision: null, liveRollbackOf: V }`.
On a lost race, if `liveRollbackOf === V` the other click already did it → return that version.

## Testing it
Fire the two requests with `Promise.all` and assert on the multiset of status codes and on
the number of documents in the collection - never only on one response.
