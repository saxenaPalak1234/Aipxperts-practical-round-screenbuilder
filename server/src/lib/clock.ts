/**
 * Single source of "now" for business logic, so tests can pin time exactly
 * (e.g. "at exactly endsAt the item is gone"). Never call `new Date()` for rules.
 */
let override: Date | null = null;

export function now(): Date {
  return override ? new Date(override.getTime()) : new Date();
}

/** Test helper. Pass `null` to return to real time. */
export function setNow(date: Date | null): void {
  override = date ? new Date(date.getTime()) : null;
}
