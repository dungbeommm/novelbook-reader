import type {
  BucketStatus,
  ChapterContentResponse,
  LibraryState,
  NovelDetail,
  NovelsResponse,
  ReaderSettings,
} from "./types";

const READER_ID_KEY = "novelbook_reader_id";

function getReaderId(): string {
  try {
    let id = localStorage.getItem(READER_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `r_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(READER_ID_KEY, id);
    }
    return id;
  } catch {
    return "default";
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("X-Reader-Id", getReaderId());
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.error) message = err.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json();
}

export function getCoverUrl(slug: string): string {
  return `/api/novels/${encodeURIComponent(slug)}/cover`;
}

export function fetchHealth(): Promise<BucketStatus> {
  return apiFetch<BucketStatus>("/api/health");
}

export function verifyAccessPassword(
  password: string
): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>("/api/auth/verify", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function triggerSync(wait = true): Promise<BucketStatus> {
  return apiFetch<BucketStatus>(`/api/sync?wait=${wait ? "1" : "0"}`, {
    method: "POST",
  });
}

export interface NovelQueryParams {
  q?: string;
  status?: string;
  lang?: string;
  hasCover?: string;
  tag?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export function fetchNovels(params: NovelQueryParams = {}): Promise<NovelsResponse> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "" && v !== null) {
      qs.set(k, String(v));
    }
  });
  return apiFetch<NovelsResponse>(`/api/novels?${qs.toString()}`);
}

export function fetchNovelDetail(slug: string): Promise<NovelDetail> {
  return apiFetch<NovelDetail>(`/api/novels/${encodeURIComponent(slug)}`);
}

// Client-side chapter memory cache for instant chapter switching
const chapterClientCache = new Map<string, Promise<ChapterContentResponse>>();

export function fetchChapter(
  slug: string,
  index: number
): Promise<ChapterContentResponse> {
  const key = `${slug}::${index}`;
  const cached = chapterClientCache.get(key);
  if (cached) return cached;

  const promise = apiFetch<ChapterContentResponse>(
    `/api/novels/${encodeURIComponent(slug)}/chapters/${index}`
  ).catch((err) => {
    chapterClientCache.delete(key);
    throw err;
  });

  if (chapterClientCache.size > 40) {
    const firstKey = chapterClientCache.keys().next().value;
    if (firstKey) chapterClientCache.delete(firstKey);
  }
  chapterClientCache.set(key, promise);
  return promise;
}

export function prefetchChapter(slug: string, index: number | null): void {
  if (index === null || index === undefined) return;
  fetchChapter(slug, index).catch(() => {});
}

export function fetchLibrary(): Promise<LibraryState> {
  return apiFetch<LibraryState>("/api/library");
}

export function toggleBookmarkApi(
  slug: string,
  bookmarked?: boolean
): Promise<{ bookmarked: boolean; bookmarks: string[] }> {
  return apiFetch("/api/library/bookmark", {
    method: "POST",
    body: JSON.stringify({ slug, bookmarked }),
  });
}

export function saveProgressApi(payload: {
  slug: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollRatio: number;
}): Promise<{ ok: boolean }> {
  return apiFetch("/api/library/progress", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function removeHistoryApi(slug: string): Promise<{ ok: boolean }> {
  return apiFetch(`/api/library/history/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export function saveSettingsApi(
  settings: Partial<ReaderSettings>
): Promise<{ ok: boolean; settings: ReaderSettings }> {
  return apiFetch("/api/library/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}
