import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { api } from './client';
import type {
  ContentItem,
  ContentKind,
  ContentPage,
  ContentState,
  Draft,
  Me,
  NewContent,
  Preview,
  Row,
  VersionSummary,
} from './types';

export const qk = {
  me: ['me'] as const,
  content: (f: ContentFilters) => ['content', 'list', f] as const,
  contentAll: ['content', 'all'] as const,
  draft: ['screen', 'draft'] as const,
  versions: ['screen', 'versions'] as const,
  preview: (p: PreviewParams) => ['screen', 'preview', p] as const,
};

/* ------------------------------------------------------------------ session */

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: ({ signal }) => api<Me>('GET', '/api/auth/me', { signal, skipSessionCheck: true }),
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api<Me>('POST', '/api/auth/login', { body, skipSessionCheck: true }),
    onSuccess: (me) => {
      qc.clear(); // never show the previous user's cached data
      qc.setQueryData(qk.me, me);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('POST', '/api/auth/logout', { skipSessionCheck: true }),
    onSettled: () => qc.clear(),
  });
}

/* ------------------------------------------------------------------ content */

export interface ContentFilters {
  kind?: ContentKind | '';
  state?: ContentState | '';
  q?: string;
}

function contentQs(f: ContentFilters, cursor?: string | null, limit = 25): string {
  const p = new URLSearchParams();
  if (f.kind) p.set('kind', f.kind);
  if (f.state) p.set('state', f.state);
  if (f.q?.trim()) p.set('q', f.q.trim());
  p.set('limit', String(limit));
  if (cursor) p.set('cursor', cursor);
  return p.toString();
}

export function useContentList(filters: ContentFilters) {
  return useInfiniteQuery({
    queryKey: qk.content(filters),
    queryFn: ({ pageParam, signal }) =>
      api<ContentPage>('GET', `/api/content?${contentQs(filters, pageParam)}`, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });
}

/**
 * The whole library as an id → item map (pages through with limit 100). Used to show
 * titles, thumbnails and state badges for ids stored in screen rows.
 */
export function useContentIndex() {
  return useQuery({
    queryKey: qk.contentAll,
    queryFn: async ({ signal }) => {
      const map = new Map<string, ContentItem>();
      let cursor: string | null = null;
      do {
        const page: ContentPage = await api<ContentPage>('GET', `/api/content?${contentQs({}, cursor, 100)}`, { signal });
        page.items.forEach((i) => map.set(i.id, i));
        cursor = page.nextCursor;
      } while (cursor);
      return map;
    },
    staleTime: 30_000,
  });
}

export function useCreateContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewContent) => api<ContentItem>('POST', '/api/content', { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['content'] }),
  });
}

export function useSetArchived() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      api<ContentItem>('PATCH', `/api/content/${id}`, { body: { archived } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['content'] }),
  });
}

/* ------------------------------------------------------------------ screen */

export function useDraft() {
  return useQuery({
    queryKey: qk.draft,
    queryFn: ({ signal }) => api<Draft>('GET', '/api/screen/draft', { signal }),
    // The builder owns a local copy; don't overwrite it behind the user's back.
    refetchOnWindowFocus: false,
  });
}

export function useSaveDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { expectedRevision: number; rows: Row[] }) => api<Draft>('PUT', '/api/screen/draft', { body }),
    onSuccess: (draft) => qc.setQueryData(qk.draft, draft),
  });
}

export interface PreviewParams {
  source: 'draft' | 'published';
  country: string;
  at?: string;
}

export function usePreview(p: PreviewParams, enabled: boolean) {
  return useQuery({
    queryKey: qk.preview(p),
    queryFn: ({ signal }) => {
      const qs = new URLSearchParams({ source: p.source, country: p.country });
      if (p.at) qs.set('at', p.at);
      return api<Preview>('GET', `/api/screen/preview?${qs.toString()}`, { signal });
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useVersions() {
  return useQuery({
    queryKey: qk.versions,
    queryFn: ({ signal }) => api<{ items: VersionSummary[] }>('GET', '/api/screen/versions', { signal }),
  });
}

export function usePublish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { expectedRevision: number; note?: string }) =>
      api<{ version: number; created: boolean }>('POST', '/api/screen/publish', { body }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['screen'] }),
  });
}

export function useRollback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (version: number) => api<{ version: number }>('POST', '/api/screen/rollback', { body: { version } }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['screen'] }),
  });
}
