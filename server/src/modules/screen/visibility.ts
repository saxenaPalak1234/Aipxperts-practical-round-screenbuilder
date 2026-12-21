/**
 * THE availability rules. Everything that decides "can a kid see this?" or
 * "what state is this item in?" goes through this file.
 *
 *   visible(item, country, at) ⇔ !archived
 *                                 ∧ (countries = [] ∨ country ∈ countries)
 *                                 ∧ startsAt ≤ at < endsAt   (endsAt null = ∞; end is exclusive)
 */
import type { ContentState } from '../content/schemas.js';

export interface Availability {
  archived: boolean;
  countries: readonly string[];
  startsAt: Date;
  endsAt: Date | null;
}

export function computeState(item: Availability, at: Date): ContentState {
  if (item.archived) return 'archived';
  const t = at.getTime();
  if (item.endsAt && item.endsAt.getTime() <= t) return 'expired';
  if (item.startsAt.getTime() > t) return 'scheduled';
  return 'live';
}

export function matchesCountry(item: Pick<Availability, 'countries'>, country: string): boolean {
  return item.countries.length === 0 || item.countries.includes(country);
}

export function isVisible(item: Availability, country: string, at: Date): boolean {
  return !item.archived && matchesCountry(item, country) && computeState(item, at) === 'live';
}

export const MAX_AGE_CEILING = 60;
export const MAX_AGE_FLOOR = 1;

/**
 * Seconds until the screen for this country can next change by itself: the earliest
 * future startsAt or endsAt among (non-archived, country-matching) items on the screen.
 * Clamped to [1, 60]. Rounded DOWN so a cached copy expires before (never after) the
 * boundary; the contract's minimum of 1 only matters when the boundary is <1s away.
 */
export function computeMaxAge(items: readonly Availability[], country: string, at: Date): number {
  return maxAgeUntil(nextBoundaryMs(items, country, at), at.getTime());
}

/** Epoch ms of the earliest future start/end relevant to `country`, or null if none. */
export function nextBoundaryMs(items: readonly Availability[], country: string, at: Date): number | null {
  const t = at.getTime();
  let next = Number.POSITIVE_INFINITY;
  for (const item of items) {
    if (item.archived || !matchesCountry(item, country)) continue;
    for (const boundary of [item.startsAt, item.endsAt]) {
      if (boundary && boundary.getTime() > t) next = Math.min(next, boundary.getTime());
    }
  }
  return Number.isFinite(next) ? next : null;
}

export function maxAgeUntil(boundaryMs: number | null, nowMs: number): number {
  if (boundaryMs === null) return MAX_AGE_CEILING;
  const seconds = Math.floor((boundaryMs - nowMs) / 1000);
  return Math.min(MAX_AGE_CEILING, Math.max(MAX_AGE_FLOOR, seconds));
}
