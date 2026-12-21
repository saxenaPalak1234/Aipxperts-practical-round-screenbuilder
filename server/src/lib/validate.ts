import { Types } from 'mongoose';
import { z } from 'zod';
import { errors } from './errors.js';

/** Turn zod issues into `{ "availability.endsAt": "message" }` for field-level UI errors. */
export function issuesToFields(issues: readonly z.core.$ZodIssue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys) {
        fields[[...issue.path, key].join('.')] = 'Unknown field.';
      }
      continue;
    }
    const key = issue.path.length ? issue.path.join('.') : '_';
    // Keep the first message per field: it is usually the most specific.
    if (!(key in fields)) fields[key] = issue.message;
  }
  return fields;
}

export function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw errors.validation(issuesToFields(result.error.issues));
  return result.data;
}

/** Strict ObjectId check: 24 hex chars only (Mongoose's isValid also accepts 12-byte strings). */
export function toObjectIdOrNull(id: string): Types.ObjectId | null {
  return /^[a-f\d]{24}$/i.test(id) ? new Types.ObjectId(id) : null;
}

export const objectIdString = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Must be a valid id.');
