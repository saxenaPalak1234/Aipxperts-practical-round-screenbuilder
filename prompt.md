# Prompt history

**Tool:** Claude Code (VS Code extension), model Claude Opus 5.5, used as an agent that reads,
writes and runs code. Context file: [CLAUDE.md](CLAUDE.md). Project skills, written in
prompt #4 and then followed: [.claude/skills/](.claude/skills/) (`tenant-safe-endpoint`,
`atomic-concurrency`, `frontend-feature`).

Prompts are copied exactly as sent. Times are IST on 2026-12-21. Where I didn't note the
exact time it says so.

---

## 1. Understand the brief (Claude Code, Opus 5.5), about 12:05
Prompt (exactly as sent):
> Hey, claude, as of now i have this Task from the company, we are allowed to use any kind of AI to make this task. so first you need to understand the requiremnt abt the task whats excatly task abt techstack and all.

What came back: a summary of hard-brief.pdf and seed-data.json covering the stack, features,
priority order, API contract, scoring and deliverables, plus the hard parts (tenant only from the
session, conditional `findOneAndUpdate` for saves, a unique version index for publish). It also
pointed out that Node, Docker and MongoDB were not installed.
What I did: kept it as my checklist. I noted its warning to start the recording before writing
code or prompts.

## 2. Install tooling (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> okay, get it, based on the task, neeed to install some stuff like node and other stuff, as of now in my mac its not present cause of im not using it cause of i used prviosu compnay device so. so u need to install each and evrything one by one,

What came back: it installed Node v26.15.1 LTS into `~/.local/node` after checking the SHA-256,
added it to PATH in `~/.zshrc`, and opened the Xcode Command Line Tools installer for git. It
said MongoDB and Docker are not needed because `mongodb-memory-server` provides MongoDB.
What I did: kept it. The git install needed me to click through a macOS dialog.

## 3. Check install status (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> chekc now

What came back: Node and npm were working. Git was not installed yet because the installer
dialog was still waiting.
What I did: decided to set up git at the end and carry on with the project.

## 4. Build the project: rules, skills, plan, then code (Claude Code, Opus 5.5), 12:21
Prompt (exactly as sent):
> no worries abt git as of now, we can setup it in last, till then u can go for project devlopment okayy, so now u need to work on the project
>
> in this floww
>
> firts understand the requiremnt
>
> basedd on requiremnt techstack, u need to create
>
> clude skills, clude rules, and claude plan
>
>
> and based on this alll
>
> u need to start devloping this project, code qulity shoud be production level,all doc shoud be there for technical,
>
> so make end to end task perfectlyy, with best ui and best backend arch and database

What came back, in order:
1. **Rules, skills and plan:**
   - `CLAUDE.md` with the non-negotiable rules: tenant only from the session, no
     read-then-write, injected clock, one visibility module, the fixed error codes.
   - Three project skills.
   - `docs/PLAN.md`, following the brief's priority order.
2. **Backend:** Express 5, zod strict schemas, models with indexes, auth (JWT in an HttpOnly
   cookie), content, draft/publish/rollback using conditional atomic updates, the public API with
   max-age, ETag and an in-process cache, and the seed.
3. **Backend tests:** 53 Supertest tests.
4. **React UI:** login, content table and form, screen builder with the 409 flow and unsaved-changes
   guard, preview, and publish/versions/rollback.
5. **Web tests:** 5 Vitest tests.
6. **Docs:** README, ARCHITECTURE.md and API.md.

What I did:
- **Kept:** the code above.
- **Fixed during the session:** the 4 problems in the Reflection, found by running the type
  checker, the tests and a curl smoke test against the running servers.
- **Smoke test checked:** wrong email = wrong password, cross-tenant 404, stale save 409, editor
  403, parallel publish giving one 201 and one 200, BR vs US public results, 304 on a matching
  ETag, preview showing scheduled content 6 days ahead.

## 5. Use MongoDB Atlas instead of the embedded database (Claude Code, Opus 5.5), about 12:40
Prompt (exactly as sent; the file it points to holds the Atlas credentials and is not committed):
> @.env.local  bro check this i added mongo db creds here, u need to use this for live monmgo db datat okay

What came back:
- **Config:** `env.ts` now loads `.env` files (tests never read them), adds `MONGODB_DB` because
  the Atlas URI has no database name, and logs the host only, never the URI.
- **Seed:** clears the app's collections instead of `dropDatabase`, which Atlas users are often
  not allowed to run.
- **Git:** all `.env*` files are ignored.
- **Blocked step:** the agent's first attempt to seed Atlas was blocked by its safety check
  because it wipes data. It then ran a read-only ping, showed the `screen-builder` database was
  empty, and only after that seeded it.

What I did: kept it. Checked that login, the content list and the draft work against Atlas, and
that all tests still pass on the in-memory database.

## 6. Test users (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> lmk test user creds

What came back: the three seeded accounts and the shared test password from seed-data.json.
What I did: used them to log in.

## 7. Admin login (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> admin login details and endpoint

What came back: there is no admin role in the brief; publisher is the highest role. Login
endpoint `POST /api/auth/login` with a curl example.
What I did: kept it. No code change.

## 8. What is left (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> anything left?

What came back: a checklist of what was left: git setup, GitHub repo, changing the Atlas
password, recordings, README times, and my own notes in this file.
What I did: started on git next.

## 9. Git and GitHub CLI (Claude Code, Opus 5.5), time not noted
Prompt (exactly as sent):
> lets connect with git cli, for upcoming deployment

What came back: installed the GitHub CLI (checksum verified), created the local repo, and checked
that no secret was staged (it searched the staged files for the Atlas password). It asked which
commit identity to use; I chose the GitHub no-reply email.

---

## Reflection

### Where the AI was wrong or weak, and how it was caught
1. **The server cache outlived the 1-second max-age floor.** The first version cached the public
   body for the same lifetime as the HTTP `max-age`. When a boundary was under a second away,
   that lifetime was clamped up to 1 s, so a cached copy kept showing an item for up to a second
   after it started or ended.
   - **Caught by:** the boundary test ("exactly at start / 1 ms before end / exactly at end"),
     which failed with `expected ['Always'] to equal ['Window','Always']`.
   - **Fix:** the server cache now expires at the exact boundary time. Only the HTTP header keeps
     the contract's 1 s floor.
2. **max-age was first rounded up (`Math.ceil`).** That lets a client cache stay valid for up to
   a second past the change.
   - **Caught by:** reviewing `visibility.ts` against the rule "kids must never see content that
     is not live".
   - **Fix:** `Math.floor`, plus a test (12.999 s gives 12).
3. **It assumed older library APIs.** It used Mongoose's `FilterQuery` type, renamed to
   `QueryFilter` in Mongoose 9, and the deprecated `{ new: true }` option.
   - **Caught by:** `tsc` failed on the first; a deprecation warning flooded the test output for
     the second.
   - **Fix:** switched to `QueryFilter` and `returnDocument: 'after'`.
4. **Flaky first test run on a fresh machine.** Four test workers downloaded the mongod binary at
   the same time and fought over its lock file.
   - **Caught by:** the first `vitest run` failed with `Cannot unlock file … 8.3.16.lock`.
   - **Fix:** a Vitest `globalSetup` downloads the binary once before the workers start. This
     matters for reviewers running `npm test` on a clean machine.

### Best prompt and why it worked
#4 worked because it set the order: rules and plan first, then code. The plan wrote the grading
rules into `CLAUDE.md` and the skills (tenant from the session, atomic conditional updates,
injected clock) before any endpoint existed, so the generated code followed them from the start.
It never produced a read-then-write publish that would need rewriting.

### What I would prompt differently next time
- Ask for the boundary and concurrency tests **before** the implementation, so mistake 1 is
  caught by design rather than by luck.
- Pin library major versions in the prompt (or ask the AI to check installed versions first),
  so it doesn't write against an older API.
- Split the big build prompt into smaller ones (backend core → tests → UI), each with a clear
  "done when", to make reviewing the diffs easier.
