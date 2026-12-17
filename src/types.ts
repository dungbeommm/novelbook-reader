export interface ChapterMeta {
  index: number;
  title: string;
  file: string;
}

export interface NovelSummary {
  slug: string;
  folder: string;
  title: string;
  author: string;
  status: string;
  description: string;
  tags: string[];
  language: "vi" | "zh";
  hasCover: boolean;
  coverFile: string;
  totalChapters: number;
  chapterCount: number;
  updatedAt: string | null;
  sourceType: "info-json" | "tree-fallback";
  genre?: string;
  translationStatus?: "DaDich" | "DangDich" | "ChuaDich" | "";
  enriched?: boolean;
}

export interface NovelDetail extends NovelSummary {
  hfUrl: string;
  chapters: ChapterMeta[];
}

export interface ChapterContentResponse {
  novel: {
    slug: string;
    title: string;
    author: string;
    status: string;
    language: "vi" | "zh";
    hasCover: boolean;
    chapterCount: number;
  };
  chapter: {
    index: number;
    position: number;
    title: string;
    file: string;
    content: string;
    paragraphs: string[];
    wordCount: number;
    charCount: number;
    prevIndex: number | null;
    prevTitle?: string | null;
    nextIndex: number | null;
    nextTitle?: string | null;
  };
}

export interface BucketStatus {
  ok: boolean;
  bucketId: string;
  bucketUrl: string;
  novelCount: number;
  withCoverCount: number;
  totalChapters: number;
  totalBucketFiles: number | null;
  bucketSize: number | null;
  bucketUpdatedAt: string | null;
  lastSyncedAt: string | null;
  syncing: boolean;
  syncError: string | null;
}

export interface NovelsResponse {
  items: NovelSummary[];
  featured?: NovelSummary[];
  rankings?: NovelSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets: {
    statuses: Record<string, number>;
    tags: Array<{ name: string; count: number }>;
    languages: { vi: number; zh: number };
  };
  syncing: boolean;
  lastSyncedAt: string | null;
}

export type ReaderTheme = "white" | "sepia" | "sage" | "night";
export type ReaderFont = "lora" | "newsreader" | "sans" | "mono";
export type ReaderWidth = "narrow" | "medium" | "wide";

export interface ReaderSettings {
  theme: ReaderTheme;
  fontFamily: ReaderFont;
  fontSize: number;
  lineHeight: number;
  maxWidth: ReaderWidth;
  textAlign: "left" | "justify";
  paragraphSpacing?: "compact" | "normal" | "relaxed";
  indentFirstLine?: boolean;
}

export interface ReadingHistoryItem {
  slug: string;
  chapterIndex: number;
  chapterTitle: string;
  scrollRatio: number;
  updatedAt: string;
  novel: NovelSummary;
}

export interface LibraryState {
  bookmarks: string[];
  bookmarkedNovels: NovelSummary[];
  history: ReadingHistoryItem[];
  settings: ReaderSettings;
}
