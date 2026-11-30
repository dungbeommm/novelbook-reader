import fs from "node:fs/promises";
import path from "node:path";

const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const LIBRARY_FILE = path.join(CACHE_DIR, "library.json");

const DEFAULT_READER_SETTINGS = {
  theme: "sepia",
  fontFamily: "lora",
  fontSize: 19,
  lineHeight: 1.85,
  maxWidth: "medium",
  textAlign: "left",
  paragraphSpacing: "normal",
  indentFirstLine: false,
};

export class LibraryStore {
  constructor() {
    this.data = {};
    this.writeQueue = Promise.resolve();
  }

  async init() {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(LIBRARY_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        this.data = parsed;
      }
    } catch {
      this.data = {};
    }
  }

  getReaderState(readerId = "default") {
    const id = this.normalizeId(readerId);
    if (!this.data[id]) {
      this.data[id] = {
        bookmarks: [],
        history: [],
        settings: { ...DEFAULT_READER_SETTINGS },
      };
    }
    return this.data[id];
  }

  normalizeId(readerId) {
    const cleaned = String(readerId || "default")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 64);
    return cleaned || "default";
  }

  persist() {
    this.writeQueue = this.writeQueue.then(async () => {
      const tmp = `${LIBRARY_FILE}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(this.data, null, 2), "utf8");
      await fs.rename(tmp, LIBRARY_FILE);
    });
    return this.writeQueue;
  }

  async toggleBookmark(readerId, slug, forceState) {
    const state = this.getReaderState(readerId);
    const exists = state.bookmarks.includes(slug);
    const shouldBookmark =
      typeof forceState === "boolean" ? forceState : !exists;

    if (shouldBookmark && !exists) {
      state.bookmarks.unshift(slug);
    } else if (!shouldBookmark && exists) {
      state.bookmarks = state.bookmarks.filter((s) => s !== slug);
    }
    await this.persist();
    return { bookmarked: shouldBookmark, bookmarks: state.bookmarks };
  }

  async saveProgress(
    readerId,
    { slug, chapterIndex, chapterTitle, scrollRatio = 0 }
  ) {
    if (!slug || chapterIndex === undefined) return null;
    const state = this.getReaderState(readerId);
    const entry = {
      slug,
      chapterIndex: Number(chapterIndex),
      chapterTitle: String(chapterTitle || `Chương ${chapterIndex}`),
      scrollRatio: Math.max(0, Math.min(1, Number(scrollRatio) || 0)),
      updatedAt: new Date().toISOString(),
    };
    state.history = [
      entry,
      ...state.history.filter((h) => h.slug !== slug),
    ].slice(0, 60);
    await this.persist();
    return entry;
  }

  async removeHistory(readerId, slug) {
    const state = this.getReaderState(readerId);
    state.history = state.history.filter((h) => h.slug !== slug);
    await this.persist();
    return state.history;
  }

  async saveSettings(readerId, settings) {
    const state = this.getReaderState(readerId);
    state.settings = {
      ...DEFAULT_READER_SETTINGS,
      ...state.settings,
      ...settings,
    };
    await this.persist();
    return state.settings;
  }
}
