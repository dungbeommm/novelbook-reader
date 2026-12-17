import fs from "node:fs/promises";
import path from "node:path";
import {
  applyInfoToSummary,
  cleanChapterContent,
  encodeBucketPath,
  isRootStoryDir,
  mapWithConcurrency,
  MAPPING_PATH,
  normalizeBucketId,
  parseChapterFromFilename,
  parseLinkNext,
  slugify,
  stripVietnameseAccents,
  summaryFromStoryFolder,
  TONGKHO_GROUPS,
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
// Catalog discovery is one mapping.json fetch (~3MB); 30min is plenty and
// far kinder to a 1GB box / HF rate limits than the old 5min full resync.
const SYNC_INTERVAL_MS = Number(process.env.SYNC_INTERVAL_MS || 30 * 60 * 1000);
// Only used by the fallback tree scan (mapping.json missing).
const SYNC_CONCURRENCY = Math.max(1, Number(process.env.SYNC_CONCURRENCY || 4));
// Background info.json enrichment; 0 disables it.
const ENRICH_CONCURRENCY = Math.max(
  0,
  Number(process.env.ENRICH_CONCURRENCY ?? 2) || 0
);
const MEMORY_CHAPTER_LIMIT = 300;
const CHAPTER_LIST_CACHE_LIMIT = 50; // novels whose chapter list we keep in RAM
const ENRICH_PERSIST_EVERY = 100;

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
    // LRU of chapter lists for novels actually opened (bounded, see
    // CHAPTER_LIST_CACHE_LIMIT) — never the whole catalog.
    this.chaptersBySlug = new Map();
    this.detailInflight = new Map();
    this.coverMissingSlugs = new Set();
    this.bucketMeta = null;

    this.syncing = false;
    this.syncError = null;
    this.lastSyncedAt = null;
    this.syncPromise = null;
    this.chapterMemoryCache = new Map();

    this.enriching = false;
    this.enrichStopped = false;
    this.enrichPromise = null;
    this.saveChain = Promise.resolve();
    this.listMetaCache = null;
    this.listMetaCacheAt = 0;
  }

  async init() {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.mkdir(COVERS_CACHE_DIR, { recursive: true });
    await fs.mkdir(CHAPTERS_CACHE_DIR, { recursive: true });

    const loaded = await this.loadCatalogFromDisk();
    if (loaded) {
      const age = Date.now() - (this.lastSyncedAt ? Date.parse(this.lastSyncedAt) : 0);
      if (age > SYNC_INTERVAL_MS) {
        this.syncCatalog().catch((err) =>
          console.error("[BucketService] Background sync failed:", err.message)
        );
      } else {
        this.startEnrich();
      }
    } else {
      this.syncCatalog().catch((err) =>
        console.error("[BucketService] Initial sync failed:", err.message)
      );
    }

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

    for (const item of parsed.novels || []) {
      // Summaries only: any chapters[] from an old cache format is dropped,
      // chapter lists are fetched lazily per novel.
      const { chapters, ...summary } = item;
      if (summary.enriched === undefined) {
        summary.enriched = (summary.chapterCount || 0) > 0;
      }
      if (!summary.searchKey) {
        summary.searchKey = stripVietnameseAccents(
          `${summary.title} ${summary.author} ${summary.folder} ${summary.genre || ""}`
        );
      }
      novels.push(summary);
      bySlug.set(summary.slug, summary);
      if (summary.folder) byFolder.set(summary.folder, summary);
    }

    this.novels = novels;
    this.bySlug = bySlug;
    this.byFolder = byFolder;
    this.chaptersBySlug = new Map();
    this.listMetaCache = null;
  }

  saveCatalogToDisk() {
    // Serialize saves; strip searchKey (recomputed on load) to keep the
    // cache file and stringify peak small.
    const run = async () => {
      const novels = this.novels.map(({ searchKey, ...rest }) => rest);
      const payload = {
        bucketId: this.bucketId,
        bucketMeta: this.bucketMeta,
        lastSyncedAt: this.lastSyncedAt,
        novels,
      };
      const tmp = `${CATALOG_CACHE_FILE}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(payload), "utf8");
      await fs.rename(tmp, CATALOG_CACHE_FILE);
    };
    this.saveChain = this.saveChain.then(run, run);
    return this.saveChain;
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

  // --- Discovery -----------------------------------------------------------
  // Primary: _catalog_tongkho/mapping.json (one request, whole catalog).
  // Root story folders not present in the mapping are merged in.
  // Fallback (mapping unavailable): scan TongKho/<group>/<genre>/<story>
  // plus root story folders. Either way only lightweight summaries are
  // built — info.json is never fetched in bulk here.
  async discoverSummaries() {
    let summaries = null;
    try {
      const res = await fetchWithTimeout(
        `${this.resolveBase}/${encodeBucketPath(MAPPING_PATH)}`,
        {},
        60000
      );
      if (res.ok) {
        const mapping = await res.json();
        if (mapping && typeof mapping === "object" && !Array.isArray(mapping)) {
          summaries = Object.entries(mapping)
            .filter(([, folder]) => typeof folder === "string" && folder)
            .map(([title, folder]) =>
              summaryFromStoryFolder(folder, { titleHint: title })
            );
        }
      } else {
        console.warn(`[BucketService] mapping.json HTTP ${res.status}, falling back to tree scan`);
      }
    } catch (err) {
      console.warn(`[BucketService] mapping.json failed (${err.message}), falling back to tree scan`);
    }

    if (summaries && summaries.length > 0) {
      const knownTitles = new Set(
        summaries.map((s) => stripVietnameseAccents(s.title))
      );
      const knownFolders = new Set(summaries.map((s) => s.folder));
      try {
        const rootItems = await this.fetchTreePaginated("");
        for (const item of rootItems) {
          if (item.type !== "directory" || !isRootStoryDir(item.path)) continue;
          if (knownFolders.has(item.path)) continue;
          if (knownTitles.has(stripVietnameseAccents(item.path))) continue;
          summaries.push(
            summaryFromStoryFolder(item.path, { updatedAt: item.uploadedAt })
          );
        }
      } catch {
        // Root merge is best-effort; the mapping alone is a full catalog.
      }
      return summaries;
    }

    return this.scanTreeSummaries();
  }

  async scanTreeSummaries() {
    const summaries = [];
    const rootItems = await this.fetchTreePaginated("");
    for (const item of rootItems) {
      if (item.type === "directory" && isRootStoryDir(item.path)) {
        summaries.push(
          summaryFromStoryFolder(item.path, { updatedAt: item.uploadedAt })
        );
      }
    }

    for (const group of TONGKHO_GROUPS) {
      let genreDirs = [];
      try {
        genreDirs = (await this.fetchTreePaginated(`TongKho/${group}`)).filter(
          (i) => i.type === "directory"
        );
      } catch (err) {
        console.warn(`[BucketService] scan TongKho/${group} failed: ${err.message}`);
        continue;
      }
      await mapWithConcurrency(genreDirs, SYNC_CONCURRENCY, async (genreDir) => {
        try {
          const storyDirs = (await this.fetchTreePaginated(genreDir.path)).filter(
            (i) => i.type === "directory"
          );
          for (const dir of storyDirs) {
            summaries.push(
              summaryFromStoryFolder(dir.path, { updatedAt: dir.uploadedAt })
            );
          }
        } catch (err) {
          console.warn(`[BucketService] scan ${genreDir.path} failed: ${err.message}`);
        }
      });
    }
    return summaries;
  }

  buildCanonicalRecords(rawRecords) {
    const validRecords = rawRecords.filter(Boolean);
    // Deterministic order: translated first, then title. Mapping summaries
    // have no updatedAt, so date order is meaningless for most of the catalog.
    const groupRank = { DaDich: 0, DangDich: 1, ChuaDich: 2 };
    validRecords.sort((a, b) => {
      const rA = groupRank[a.translationStatus] ?? 3;
      const rB = groupRank[b.translationStatus] ?? 3;
      if (rA !== rB) return rA - rB;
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
        const [bucketMeta, discovered] = await Promise.all([
          this.fetchBucketMeta().catch(() => null),
          this.discoverSummaries(),
        ]);
        this.bucketMeta = bucketMeta;

        // Carry enriched fields over from the previous catalog (by folder,
        // then by title for folders that moved into TongKho).
        const prevByFolder = new Map(this.byFolder);
        const prevByTitle = new Map();
        for (const prev of this.novels) {
          if (prev.enriched) {
            prevByTitle.set(stripVietnameseAccents(prev.title), prev);
          }
        }
        for (const summary of discovered) {
          const prev =
            prevByFolder.get(summary.folder) ||
            prevByTitle.get(stripVietnameseAccents(summary.title));
          if (prev && prev.enriched) {
            const { folder, genre, translationStatus, slug, ...enrichedFields } = prev;
            Object.assign(summary, enrichedFields, {
              folder: summary.folder,
              genre: summary.genre,
              translationStatus: summary.translationStatus,
            });
            summary.searchKey = stripVietnameseAccents(
              `${summary.title} ${summary.author} ${summary.folder} ${summary.genre || ""}`
            );
          }
        }

        const validRecords = this.buildCanonicalRecords(discovered);
        this.lastSyncedAt = new Date().toISOString();
        this.applyCatalogData({
          bucketMeta: this.bucketMeta,
          lastSyncedAt: this.lastSyncedAt,
          novels: validRecords,
        });
        await this.saveCatalogToDisk();
        const enrichedCount = validRecords.filter((n) => n.enriched).length;
        console.log(
          `[BucketService] Synced ${validRecords.length} novels (${enrichedCount} enriched) in ${Date.now() - started}ms`
        );
        this.startEnrich();
        return {
          novelCount: validRecords.length,
          enrichedCount,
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

  // --- Background enrichment ----------------------------------------------
  // Fetches info.json gradually (default concurrency 2) to fill author /
  // status / chapterCount / description into summaries. Chapter lists are
  // parsed only to count them and immediately discarded. Stops outright on
  // HTTP 429; enriched summaries persist so restarts don't redo the work.
  startEnrich() {
    if (ENRICH_CONCURRENCY === 0 || this.enrichPromise || this.enrichStopped) {
      return;
    }
    const queue = this.novels.filter((n) => !n.enriched);
    if (queue.length === 0) return;
    this.enriching = true;
    console.log(
      `[BucketService] Enriching ${queue.length} novels (concurrency ${ENRICH_CONCURRENCY})...`
    );

    let cursor = 0;
    let doneSincePersist = 0;
    const worker = async () => {
      while (!this.enrichStopped) {
        const summary = queue[cursor++];
        if (!summary) break;
        // The catalog may have been re-synced under us; only enrich the
        // object that is still live.
        if (this.bySlug.get(summary.slug) !== summary) continue;
        try {
          const outcome = await this.fetchInfoInto(summary);
          if (outcome === "rate-limited") {
            this.enrichStopped = true;
            console.warn("[BucketService] Enrich stopped: HF returned 429");
            break;
          }
        } catch {
          // Transient failure: leave unenriched for a later run.
          continue;
        }
        if (++doneSincePersist >= ENRICH_PERSIST_EVERY) {
          doneSincePersist = 0;
          this.listMetaCache = null;
          this.saveCatalogToDisk().catch(() => {});
        }
      }
    };

    this.enrichPromise = Promise.all(
      Array.from({ length: ENRICH_CONCURRENCY }, () => worker())
    )
      .then(async () => {
        this.listMetaCache = null;
        await this.saveCatalogToDisk().catch(() => {});
        const enrichedCount = this.novels.filter((n) => n.enriched).length;
        console.log(
          `[BucketService] Enrich pass finished: ${enrichedCount}/${this.novels.length} enriched`
        );
      })
      .finally(() => {
        this.enriching = false;
        this.enrichPromise = null;
      });
  }

  // Fetch one info.json into a summary. Returns "ok" | "missing" |
  // "rate-limited". Throws on transient network errors.
  async fetchInfoInto(summary) {
    const infoUrl = `${this.resolveBase}/${encodeBucketPath(`${summary.folder}/info.json`)}`;
    const res = await fetchWithTimeout(infoUrl, {}, 20000);
    if (res.status === 429) return "rate-limited";
    if (!res.ok) {
      if (res.status === 404) {
        // No info.json: mark enriched so enrich doesn't retry forever;
        // detail view can still tree-fallback for chapters.
        summary.enriched = true;
        return "missing";
      }
      throw new Error(`info.json HTTP ${res.status}`);
    }
    const info = await res.json();
    applyInfoToSummary(summary, info); // chapters discarded by caller here
    return "ok";
  }

  // --- Lazy detail ---------------------------------------------------------
  async ensureChapters(summary) {
    const cached = this.chaptersBySlug.get(summary.slug);
    if (cached) {
      this.chaptersBySlug.delete(summary.slug);
      this.chaptersBySlug.set(summary.slug, cached);
      return cached;
    }
    if (this.detailInflight.has(summary.slug)) {
      return this.detailInflight.get(summary.slug);
    }

    const promise = (async () => {
      let chapters = [];
      const infoUrl = `${this.resolveBase}/${encodeBucketPath(`${summary.folder}/info.json`)}`;
      const res = await fetchWithTimeout(infoUrl, {}, 25000);
      if (res.status === 429) {
        throw new Error("HF bucket rate limited (429), thử lại sau");
      }
      if (res.ok) {
        const info = await res.json();
        chapters = applyInfoToSummary(summary, info);
        this.listMetaCache = null;
      } else {
        // Tree fallback: derive chapters from .txt files in the folder.
        const items = await this.fetchTreePaginated(summary.folder);
        summary.hasCover = items.some(
          (x) => x.type === "file" && x.path.toLowerCase().endsWith("/cover.png")
        );
        summary.coverFile = summary.hasCover ? "cover.png" : "";
        chapters = items
          .filter((x) => x.type === "file" && x.path.toLowerCase().endsWith(".txt"))
          .map((x, idx) =>
            parseChapterFromFilename(x.path.split("/").pop(), idx + 1)
          )
          .sort((a, b) => a.index - b.index || a.file.localeCompare(b.file));
        summary.chapterCount = chapters.length;
        summary.totalChapters = Math.max(summary.totalChapters, chapters.length);
        summary.enriched = true;
      }

      if (chapters.length > 0) {
        if (this.chaptersBySlug.size >= CHAPTER_LIST_CACHE_LIMIT) {
          const oldest = this.chaptersBySlug.keys().next().value;
          this.chaptersBySlug.delete(oldest);
        }
        this.chaptersBySlug.set(summary.slug, chapters);
      }
      return chapters;
    })();

    this.detailInflight.set(summary.slug, promise);
    try {
      return await promise;
    } finally {
      this.detailInflight.delete(summary.slug);
    }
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
      enrichedCount: this.novels.filter((n) => n.enriched).length,
      enriching: this.enriching,
      totalBucketFiles: this.bucketMeta?.totalFiles || null,
      bucketSize: this.bucketMeta?.size || null,
      bucketUpdatedAt: this.bucketMeta?.updatedAt || null,
      lastSyncedAt: this.lastSyncedAt,
      syncing: this.syncing,
      syncError: this.syncError,
    };
  }

  listMeta() {
    const now = Date.now();
    if (this.listMetaCache && now - this.listMetaCacheAt < 30000) {
      return this.listMetaCache;
    }
    const tagCounts = new Map();
    const statusCounts = {};
    let vi = 0;
    let zh = 0;
    for (const n of this.novels) {
      statusCounts[n.status] = (statusCounts[n.status] || 0) + 1;
      if (n.language === "zh") zh++;
      else vi++;
      for (const t of n.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([name, count]) => ({ name, count }));
    const featured = this.novels
      .filter((n) => n.hasCover && n.description && n.description.length > 60)
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 6);
    const rankings = [...this.novels]
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 10);
    this.listMetaCache = {
      featured,
      rankings,
      facets: {
        statuses: statusCounts,
        tags: topTags,
        languages: { vi, zh },
      },
    };
    this.listMetaCacheAt = now;
    return this.listMetaCache;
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
          const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
          const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
          if (tB !== tA) return tB - tA;
          if (b.chapterCount !== a.chapterCount) {
            return b.chapterCount - a.chapterCount;
          }
          const groupRank = { DaDich: 0, DangDich: 1, ChuaDich: 2 };
          const rA = groupRank[a.translationStatus] ?? 3;
          const rB = groupRank[b.translationStatus] ?? 3;
          if (rA !== rB) return rA - rB;
          return a.title.localeCompare(b.title, "vi");
        });
        break;
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 24, 1), 200);
    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
    const start = (safePage - 1) * safeLimit;
    const items = sorted.slice(start, start + safeLimit);
    const { featured, rankings, facets } = this.listMeta();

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
      facets,
    };
  }

  async getNovelDetail(slug) {
    const summary = this.bySlug.get(slug);
    if (!summary) return null;
    const chapters = await this.ensureChapters(summary);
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
    if (this.coverMissingSlugs.has(slug)) return null;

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
      if (res.status === 404) {
        summary.hasCover = false;
        this.coverMissingSlugs.add(slug);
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
    const chapters = await this.ensureChapters(summary);
    if (chapters.length === 0) return { error: "NOVEL_EMPTY" };

    const targetIndex = Number(indexInput);
    let pos = chapters.findIndex((c) => c.index === targetIndex);
    if (pos === -1) {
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

      if (this.chapterMemoryCache.size >= MEMORY_CHAPTER_LIMIT) {
        const oldest = this.chapterMemoryCache.keys().next().value;
        this.chapterMemoryCache.delete(oldest);
      }
      this.chapterMemoryCache.set(cacheKey, text);
    } else {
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
