/** Wire types - mirror docs/API.md exactly. */
export type Role = 'editor' | 'publisher';
export type ContentKind = 'show' | 'game';
export type ContentState = 'archived' | 'scheduled' | 'expired' | 'live';
export type RowLayout = 'hero' | 'rail';

export interface Me {
  email: string;
  role: Role;
  tenant: string;
}

export interface ContentItem {
  id: string;
  kind: ContentKind;
  title: string;
  imageUrl: string;
  availability: { countries: string[]; startsAt: string; endsAt: string | null };
  archived: boolean;
  state: ContentState;
}

export interface ContentPage {
  items: ContentItem[];
  nextCursor: string | null;
}

export interface NewContent {
  kind: ContentKind;
  title: string;
  imageUrl: string;
  availability: { countries: string[]; startsAt: string; endsAt: string | null };
}

export interface Row {
  id: string;
  title: string;
  layout: RowLayout;
  items: string[];
}

export interface Draft {
  revision: number;
  rows: Row[];
  publishedRevision: number | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface PublicItem {
  id: string;
  kind: ContentKind;
  title: string;
  imageUrl: string;
}

export interface RenderedRow {
  id: string;
  title: string;
  layout: RowLayout;
  items: PublicItem[];
}

export interface Preview {
  source: 'draft' | 'published';
  country: string;
  at: string;
  rows: RenderedRow[];
}

export interface VersionSummary {
  version: number;
  note: string | null;
  publishedBy: string;
  publishedAt: string;
  rollbackOf: number | null;
  rowCount: number;
  live: boolean;
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNKNOWN_CONTENT'
  | 'INVALID_CREDENTIALS'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'TENANT_NOT_FOUND'
  | 'NOT_PUBLISHED'
  | 'REVISION_CONFLICT'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';
