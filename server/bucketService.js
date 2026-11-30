import fs from "node:fs/promises";
import path from "node:path";
import {
  cleanChapterContent,
  cleanDescription,
  detectLanguage,
  encodeBucketPath,
  mapWithConcurrency,
  normalizeBucketId,
  parseChapterFromFilename,
  parseLinkNext,
  slugify,
  stripVietnameseAccents,
} from "./utils.js";

const DEFAULT_BUCKET_ID = normalizeBucketId(
  process.env.HF_BUCKET_ID,
  "uri410/NovelBook_KhoTruyen"
);
const HF_TOKEN = process.env.HF_TOKEN || "";
const CACHE_DIR = path.resolve(process.cwd(), ".cache");
const CATALOG_CACHE_FILE = path.join(CACHE_DIR, "catalog.json");
const COVERS_CACHE_DIR = path.join(CACHE_DIR, "covers");
const CHAPTERS_CACHE_DIR = path.join(CACHE_DIR, "chapters");
const SYNC_INTERVAL_MS = Number(process.env.SYNC_INTERVAL_MS || 5 * 60 * 1000);
const SYNC_CONCURRENCY = Number(process.env.SYNC_CONCURRENCY || 24);
const MEMORY_CHAPTER_LIMIT = 300;

function hfHeaders(extra = {}) {
  const headers = {
    "User-Agent": "NovelBookReader/1.0",
    ...extra,
  };
  if (HF_TOKEN) {
    headers.Authorization = `Bearer ${HF_TOKEN}`;
  }
  return headers;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      headers: hfHeaders(options.headers),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export class BucketService {
  constructor(bucketId = DEFAULT_BUCKET_ID) {
    this.bucketId = normalizeBucketId(bucketId, DEFAULT_BUCKET_ID);
    this.apiBase = `https://huggingface.co/api/buckets/${this.bucketId}`;
    this.resolveBase = `https://huggingface.co/buckets/${this.bucketId}/resolve`;

    this.novels = [];
    this.bySlug = new Map();
    this.byFolder = new Map();
    this.chaptersBySlug = new Map();
    this.bucketMeta = null;

    this.syncing = false;
    this.syncError = null;
    this.lastSyncedAt = null;
    this.syncPromise = null;
    this.chapterMemoryCache = new Map();
  }

  async init() {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.mkdir(COVERS_CACHE_DIR, { recursive: true });
    await fs.mkdir(CHAPTERS_CACHE_DIR, { recursive: true });

    const loaded = await this.loadCatalogFromDisk();
    if (loaded) {
      // Background refresh if stale
      const age = Date.now() - (this.lastSyncedAt ? Date.parse(this.lastSyncedAt) : 0);
      if (age > SYNC_INTERVAL_MS) {
        this.syncCatalog().catch((err) =>
          console.error("[BucketService] Background sync failed:", err.message)
        );
      }
    } else {
      // Kick off initial sync immediately (don't block HTTP listen, or await lightly)
      this.syncCatalog().catch((err) =>
        console.error("[BucketService] Initial sync failed:", err.message)
      );
    }

    // Periodic refresh
    const timer = setInterval(() => {
      this.syncCatalog().catch((err) =>
        console.error("[BucketService] Scheduled sync failed:", err.message)
      );
    }, SYNC_INTERVAL_MS);
    if (typeof timer.unref === "function") timer.unref();
  }

  async loadCatalogFromDisk() {
    try {
      const raw = await fs.readFile(CATALOG_CACHE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.novels) || parsed.novels.length === 0) return false;
      this.applyCatalogData(parsed);
      console.log(
        `[BucketService] Loaded ${this.novels.length} novels from disk cache (synced ${this.lastSyncedAt})`
      );
      return true;
    } catch {
      return false;
    }
  }

  applyCatalogData(parsed) {
    this.bucketMeta = parsed.bucketMeta || null;
    this.lastSyncedAt = parsed.lastSyncedAt || null;
    const novels = [];
    const bySlug = new Map();
    const byFolder = new Map();
    const chaptersBySlug = new Map();

    for (const item of parsed.novels || []) {
      const { chapters, ...summary } = item;
      const chapterList = Array.isArray(chapters) ? chapters : [];
      novels.push(summary);
      bySlug.set(summary.slug, summary);
      if (summary.folder) {
        byFolder.set(summary.folder, { ...summary, chapters: chapterList });
      }
      chaptersBySlug.set(summary.slug, chapterList);
    }

    this.novels = novels;
    this.bySlug = bySlug;
    this.byFolder = byFolder;
    this.chaptersBySlug = chaptersBySlug;
  }

  async saveCatalogToDisk(fullRecords) {
    const payload = {
      bucketId: this.bucketId,
      bucketMeta: this.bucketMeta,
      lastSyncedAt: this.lastSyncedAt,
      novels: fullRecords,
    };
    const tmp = `${CATALOG_CACHE_FILE}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(payload), "utf8");
    await fs.rename(tmp, CATALOG_CACHE_FILE);
  }

  async fetchBucketMeta() {
    const res = await fetchWithTimeout(this.apiBase, {}, 15000);
    if (!res.ok) throw new Error(`Bucket meta HTTP ${res.status}`);
    return res.json();
  }

  async fetchTreePaginated(dirPath = "") {
    const encoded = dirPath ? `/${encodeBucketPath(dirPath)}` : "";
    let nextUrl = `${this.apiBase}/tree${encoded}?recursive=false&limit=1000`;
    const all = [];
    let guard = 0;

    while (nextUrl && guard < 100) {
      guard++;
      const res = await fetchWithTimeout(nextUrl, {}, 25000);
      if (!res.ok) {
        throw new Error(`Tree fetch failed (${res.status}) for ${dirPath || "/"}`);
      }
      const chunk = await res.json();
      if (Array.isArray(chunk)) all.push(...chunk);
      nextUrl = parseLinkNext(res.headers.get("link"));
    }
    return all;
  }

  async checkCoverExists(folder) {
    const coverUrl = `${this.resolveBase}/${encodeBucketPath(`${folder}/cover.png`)}`;
    try {
      const res = await fetchWithTimeout(coverUrl, { method: "HEAD" }, 10000);
      return res.ok;
    } catch {
      return false;
    }
  }

  async fetchNovelRecord(dirEntry) {
    const folder = dirEntry.path;
    const infoUrl = `${this.resolveBase}/${encodeBucketPath(`${folder}/info.json`)}`;

    let info = null;
    try {
      const res = await fetchWithTimeout(infoUrl, {}, 15000);
      if (res.ok) {
        info = await res.json();
      }
    } catch {
      // Fallback to tree listing below
    }

    let rawTitle = folder;
    let author = "Chưa rõ tác giả";
    let status = "";
    let rawDescription = "";
    let chapters = [];
    let hasCover = false;
    let sourceType = "info-json";

    if (info && typeof info === "object") {
      rawTitle = (info.title || folder).trim();
      author = (info.author || "Chưa rõ tác giả").trim();
      status = (info.status || "").trim();
      rawDescription = info.description || "";
      chapters = Array.isArray(info.chapters)
        ? info.chapters.map((ch, i) => ({
            index: Number(ch.index ?? i + 1),
            title: (ch.title || ch.file || `Chương ${i + 1}`).trim(),
            file: ch.file,
          }))
        : [];

      if (typeof info.cover === "string") {
        hasCover = info.cover.trim().length > 0;
      } else {
        hasCover = await this.checkCoverExists(folder);
      }
    } else {
      sourceType = "tree-fallback";
      const items = await this.fetchTreePaginated(folder);
      hasCover = items.some(
        (x) => x.type === "file" && x.path.toLowerCase().endsWith("/cover.png")
      );
      const txtFiles = items.filter(
        (x) => x.type === "file" && x.path.toLowerCase().endsWith(".txt")
      );
      chapters = txtFiles
        .map((x, idx) => {
          const filename = x.path.split("/").pop();
          return parseChapterFromFilename(filename, idx + 1);
        })
        .sort((a, b) => a.index - b.index || a.file.localeCompare(b.file));
    }

    // Ensure chapters are sorted by index
    chapters.sort((a, b) => a.index - b.index);

    const { description, tags } = cleanDescription(rawDescription);
    const language = detectLanguage(chapters, description);
    const totalChapters = Math.max(
      chapters.length,
      Number(info?.total_chapters || 0)
    );

    return {
      folder,
      title: rawTitle,
      author,
      status: status || (chapters.length > 0 ? "Đang cập nhật" : "Chưa rõ"),
      description,
      tags,
      language,
      hasCover,
      coverFile: info?.cover || (hasCover ? "cover.png" : ""),
      totalChapters,
      chapterCount: chapters.length,
      updatedAt: dirEntry.uploadedAt || null,
      sourceType,
      searchKey: stripVietnameseAccents(`${rawTitle} ${author} ${folder}`),
      chapters,
    };
  }

  buildCanonicalRecords(rawRecords) {
    const validRecords = rawRecords.filter(Boolean).map((rec) => ({ ...rec }));
    // Deterministic ordering before assigning unique slugs
    validRecords.sort((a, b) => {
      const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      if (tB !== tA) return tB - tA;
      return a.title.localeCompare(b.title, "vi");
    });

    const usedSlugs = new Map();
    for (const rec of validRecords) {
      const baseSlug = slugify(rec.title || rec.folder);
      const count = (usedSlugs.get(baseSlug) || 0) + 1;
      usedSlugs.set(baseSlug, count);
      rec.slug = count === 1 ? baseSlug : `${baseSlug}-${count}`;
    }
    return validRecords;
  }

  async syncCatalog(force = false) {
    if (this.syncPromise) {
      if (!force) return this.syncPromise;
      await this.syncPromise;
    }

    this.syncing = true;
    this.syncError = null;

    this.syncPromise = (async () => {
      const started = Date.now();
      console.log(`[BucketService] Syncing catalog from ${this.bucketId}...`);
      try {
        const [bucketMeta, rootItems] = await Promise.all([
          this.fetchBucketMeta().catch(() => null),
          this.fetchTreePaginated(""),
        ]);

        this.bucketMeta = bucketMeta;

        const storyDirs = rootItems
          .filter(
            (item) =>
              item.type === "directory" &&
              !item.path.startsWith("_") &&
              !item.path.startsWith(".")
          )
          .sort((a, b) => {
            const tA = a.uploadedAt ? Date.parse(a.uploadedAt) : 0;
            const tB = b.uploadedAt ? Date.parse(b.uploadedAt) : 0;
            return tB - tA;
          });

        const existingByFolder = new Map(this.byFolder);
        const collected = [];
        const publishMilestones = new Set([60, 250, 750, 1800, 3200]);
        let fetchedCount = 0;

        const records = await mapWithConcurrency(
          storyDirs,
          SYNC_CONCURRENCY,
          async (dir) => {
            const cached = existingByFolder.get(dir.path);
            if (
              cached &&
              cached.updatedAt &&
              dir.uploadedAt &&
              cached.updatedAt === dir.uploadedAt &&
              cached.chapterCount > 0
            ) {
              collected.push(cached);
              return cached;
            }

            try {
              const rec = await this.fetchNovelRecord(dir);
              fetchedCount++;
              collected.push(rec);

              // Progressively publish during large cold sync so UI loads in seconds
              if (
                existingByFolder.size === 0 &&
                publishMilestones.has(collected.length)
              ) {
                const snapshot = this.buildCanonicalRecords(collected);
                this.lastSyncedAt = new Date().toISOString();
                this.applyCatalogData({
                  bucketMeta: this.bucketMeta,
                  lastSyncedAt: this.lastSyncedAt,
                  novels: snapshot,
                });
                if (collected.length >= 250) {
                  this.saveCatalogToDisk(snapshot).catch(() => {});
                }
              }

              return rec;
            } catch (err) {
              console.warn(
                `[BucketService] Failed to index "${dir.path}":`,
                err.message
              );
              return null;
            }
          }
        );

        const validRecords = this.buildCanonicalRecords(records);

        this.bucketMeta = bucketMeta;
        this.lastSyncedAt = new Date().toISOString();
        this.applyCatalogData({
          bucketMeta: this.bucketMeta,
          lastSyncedAt: this.lastSyncedAt,
          novels: validRecords,
        });

        await this.saveCatalogToDisk(validRecords);
        console.log(
          `[BucketService] Synced ${validRecords.length} novels (${fetchedCount} fetched) in ${
            Date.now() - started
          }ms`
        );
        return {
          novelCount: validRecords.length,
          fetchedCount,
          durationMs: Date.now() - started,
        };
      } catch (err) {
        this.syncError = err.message;
        throw err;
      } finally {
        this.syncing = false;
        this.syncPromise = null;
      }
    })();

    return this.syncPromise;
  }

  getStatus() {
    const withCover = this.novels.filter((n) => n.hasCover).length;
    const totalChapters = this.novels.reduce(
      (acc, n) => acc + (n.chapterCount || 0),
      0
    );
    return {
      bucketId: this.bucketId,
      bucketUrl: `https://huggingface.co/buckets/${this.bucketId}`,
      novelCount: this.novels.length,
      withCoverCount: withCover,
      totalChapters,
      totalBucketFiles: this.bucketMeta?.totalFiles || null,
      bucketSize: this.bucketMeta?.size || null,
      bucketUpdatedAt: this.bucketMeta?.updatedAt || null,
      lastSyncedAt: this.lastSyncedAt,
      syncing: this.syncing,
      syncError: this.syncError,
    };
  }

  listNovels({
    q = "",
    status = "all",
    lang = "all",
    hasCover = "all",
    tag = "",
    sort = "updated",
    page = 1,
    limit = 24,
  } = {}) {
    let filtered = this.novels;

    if (q && q.trim()) {
      const needle = stripVietnameseAccents(q.trim());
      filtered = filtered.filter((n) => n.searchKey.includes(needle));
    }
    if (status && status !== "all") {
      filtered = filtered.filter((n) => n.status === status);
    }
    if (lang && lang !== "all") {
      filtered = filtered.filter((n) => n.language === lang);
    }
    if (hasCover === "true" || hasCover === "1") {
      filtered = filtered.filter((n) => n.hasCover);
    }
    if (tag && tag !== "all") {
      const normTag = tag.toLowerCase();
      filtered = filtered.filter((n) =>
        (n.tags || []).some((t) => t.toLowerCase() === normTag)
      );
    }

    const sorted = [...filtered];
    switch (sort) {
      case "chapters":
        sorted.sort((a, b) => b.chapterCount - a.chapterCount);
        break;
      case "title":
        sorted.sort((a, b) => a.title.localeCompare(b.title, "vi"));
        break;
      case "author":
        sorted.sort((a, b) => a.author.localeCompare(b.author, "vi"));
        break;
      case "updated":
      default:
        sorted.sort((a, b) => {
          if (a.hasCover !== b.hasCover) return a.hasCover ? -1 : 1;
          const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
          const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
          if (tB !== tA) return tB - tA;
          return b.chapterCount - a.chapterCount;
        });
        break;
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 24, 1), 200);
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
    const start = (safePage - 1) * safeLimit;
    const items = sorted.slice(start, start + safeLimit);

    // Aggregate top tags & counts
    const tagCounts = new Map();
    const statusCounts = {};
    for (const n of this.novels) {
      statusCounts[n.status] = (statusCounts[n.status] || 0) + 1;
      for (const t of n.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([name, count]) => ({ name, count }));

    // Curated spotlight novels (have real cover + description)
    const featured = this.novels
      .filter((n) => n.hasCover && n.description && n.description.length > 60)
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 6);

    // Top novels by chapter count for "Bảng xếp hạng"
    const rankings = [...this.novels]
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 10);

    return {
      items,
      featured,
      rankings,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
      },
      facets: {
        statuses: statusCounts,
        tags: topTags,
        languages: {
          vi: this.novels.filter((n) => n.language === "vi").length,
          zh: this.novels.filter((n) => n.language === "zh").length,
        },
      },
    };
  }

  getNovelDetail(slug) {
    const summary = this.bySlug.get(slug);
    if (!summary) return null;
    const chapters = this.chaptersBySlug.get(slug) || [];
    return {
      ...summary,
      hfUrl: `https://huggingface.co/buckets/${this.bucketId}/tree/${encodeBucketPath(
        summary.folder
      )}`,
      chapters,
    };
  }

  async getCoverBuffer(slug) {
    const summary = this.bySlug.get(slug);
    if (!summary) return null;

    const cachePath = path.join(COVERS_CACHE_DIR, `${slug}.png`);
    try {
      const buf = await fs.readFile(cachePath);
      return { buffer: buf, contentType: "image/png" };
    } catch {
      // Cache miss -> fetch from HF
    }

    const coverName = summary.coverFile || "cover.png";
    const coverUrl = `${this.resolveBase}/${encodeBucketPath(
      `${summary.folder}/${coverName}`
    )}`;
    const res = await fetchWithTimeout(coverUrl, {}, 20000);
    if (!res.ok) {
      if (res.status === 404 && summary.hasCover) {
        summary.hasCover = false;
      }
      return null;
    }

    const arr = await res.arrayBuffer();
    const buffer = Buffer.from(arr);
    const contentType = res.headers.get("content-type") || "image/png";

    await fs.writeFile(cachePath, buffer).catch(() => {});
    if (!summary.hasCover) summary.hasCover = true;
    return { buffer, contentType };
  }

  async getChapterContent(slug, indexInput) {
    const summary = this.bySlug.get(slug);
    if (!summary) return null;
    const chapters = this.chaptersBySlug.get(slug) || [];
    if (chapters.length === 0) return { error: "NOVEL_EMPTY" };

    const targetIndex = Number(indexInput);
    let pos = chapters.findIndex((c) => c.index === targetIndex);
    if (pos === -1) {
      // Fallback: treat 1-based position if index wasn't found
      if (targetIndex >= 1 && targetIndex <= chapters.length) {
        pos = targetIndex - 1;
      } else {
        return { error: "CHAPTER_NOT_FOUND" };
      }
    }

    const chapterMeta = chapters[pos];
    const prevChapter = pos > 0 ? chapters[pos - 1] : null;
    const nextChapter = pos < chapters.length - 1 ? chapters[pos + 1] : null;
    const cacheKey = `${slug}::${chapterMeta.index}`;

    let text = this.chapterMemoryCache.get(cacheKey);
    if (text === undefined) {
      const diskDir = path.join(CHAPTERS_CACHE_DIR, slug);
      const diskPath = path.join(diskDir, `${chapterMeta.index}.txt`);
      try {
        text = await fs.readFile(diskPath, "utf8");
      } catch {
        const chapterUrl = `${this.resolveBase}/${encodeBucketPath(
          `${summary.folder}/${chapterMeta.file}`
        )}`;
        const res = await fetchWithTimeout(chapterUrl, {}, 25000);
        if (!res.ok) {
          throw new Error(`HF bucket returned ${res.status} for chapter`);
        }
        const raw = await res.text();
        text = cleanChapterContent(raw);
        await fs.mkdir(diskDir, { recursive: true }).catch(() => {});
        await fs.writeFile(diskPath, text, "utf8").catch(() => {});
      }

      // Maintain bounded LRU memory cache
      if (this.chapterMemoryCache.size >= MEMORY_CHAPTER_LIMIT) {
        const oldest = this.chapterMemoryCache.keys().next().value;
        this.chapterMemoryCache.delete(oldest);
      }
      this.chapterMemoryCache.set(cacheKey, text);
    } else {
      // Refresh LRU order
      this.chapterMemoryCache.delete(cacheKey);
      this.chapterMemoryCache.set(cacheKey, text);
    }

    const paragraphs = text
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const wordCount = text.split(/\s+/).filter(Boolean).length;

    return {
      novel: {
        slug: summary.slug,
        title: summary.title,
        author: summary.author,
        status: summary.status,
        language: summary.language,
        hasCover: summary.hasCover,
        chapterCount: chapters.length,
      },
      chapter: {
        index: chapterMeta.index,
        position: pos + 1,
        title: chapterMeta.title,
        file: chapterMeta.file,
        content: text,
        paragraphs,
        wordCount,
        charCount: text.length,
        prevIndex: prevChapter ? prevChapter.index : null,
        prevTitle: prevChapter ? prevChapter.title : null,
        nextIndex: nextChapter ? nextChapter.index : null,
        nextTitle: nextChapter ? nextChapter.title : null,
      },
    };
  }
}
