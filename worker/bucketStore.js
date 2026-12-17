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
} from "../server/utils.js";

const CATALOG_CACHE_KEY = "https://cache.novelbook.internal/catalog-v1.json";
const MAX_SUBREQUESTS_PER_SYNC = 28;

function hfHeaders(hfToken, extra = {}) {
  const headers = {
    "User-Agent": "NovelBookReader-Worker/1.0",
    ...extra,
  };
  if (hfToken) {
    headers.Authorization = `Bearer ${hfToken}`;
  }
  return headers;
}

async function fetchWithTimeout(url, hfToken, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      headers: hfHeaders(hfToken, options.headers),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function buildCanonicalRecords(rawRecords) {
  const validRecords = rawRecords.filter(Boolean).map((rec) => ({ ...rec }));
  const groupRank = { DaDich: 0, DangDich: 1, ChuaDich: 2 };
  validRecords.sort((a, b) => {
    const rA = groupRank[a.translationStatus] ?? 3;
    const rB = groupRank[b.translationStatus] ?? 3;
    if (rA !== rB) return rA - rB;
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

export class WorkerBucketStore {
  constructor(env) {
    this.env = env;
    this.bucketId = normalizeBucketId(
      env.HF_BUCKET_ID,
      "uri410/NovelBook_KhoTruyen"
    );
    this.hfToken = env.HF_TOKEN || "";
    this.apiBase = `https://huggingface.co/api/buckets/${this.bucketId}`;
    this.resolveBase = `https://huggingface.co/buckets/${this.bucketId}/resolve`;

    this.novels = [];
    this.tailTuples = [];
    this.precomputedFacets = null;
    this.precomputedFeatured = null;
    this.precomputedRankings = null;
    this.bySlug = new Map();
    this.byFolder = new Map();
    this.chaptersBySlug = new Map();
    this.bucketMeta = null;
    this.lastSyncedAt = null;
    this.syncing = false;
    this.syncError = null;
  }

  inflateTuple(tuple) {
    const [folder, slug, updatedAt] = tuple;
    return {
      ...summaryFromStoryFolder(folder, { updatedAt: updatedAt || null }),
      slug,
    };
  }

  findBySlug(slug) {
    const cached = this.bySlug.get(slug);
    if (cached) return cached;
    for (let i = 0; i < this.tailTuples.length; i++) {
      const t = this.tailTuples[i];
      if (t[1] === slug) {
        const inflated = this.inflateTuple(t);
        this.bySlug.set(slug, inflated);
        return inflated;
      }
    }
    return null;
  }

  applyCatalogData(parsed) {
    this.bucketMeta = parsed.bucketMeta || null;
    this.lastSyncedAt = parsed.lastSyncedAt || null;

    if (parsed.v === 2) {
      this.novels = Array.isArray(parsed.head) ? parsed.head : [];
      this.tailTuples = Array.isArray(parsed.tail) ? parsed.tail : [];
      this.precomputedFacets = parsed.facets || null;
      this.precomputedFeatured = parsed.featured || null;
      this.precomputedRankings = parsed.rankings || null;

      this.bySlug = new Map();
      this.byFolder = new Map();
      this.chaptersBySlug = new Map();
      for (const summary of this.novels) {
        this.bySlug.set(summary.slug, summary);
        if (summary.folder) this.byFolder.set(summary.folder, summary);
      }
      return;
    }

    this.tailTuples = [];
    this.precomputedFacets = null;
    this.precomputedFeatured = null;
    this.precomputedRankings = null;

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

  async ensureLoaded() {
    if (this.novels.length > 0) return;

    // 1. Optional KV cache
    if (this.env.NOVELBOOK_KV) {
      try {
        const kvRaw = await this.env.NOVELBOOK_KV.get("catalog:v1", "json");
        if (kvRaw && Array.isArray(kvRaw.novels) && kvRaw.novels.length > 0) {
          this.applyCatalogData(kvRaw);
          return;
        }
      } catch {
        // ignore KV read errors
      }
    }

    // 2. Cloudflare Edge Cache
    try {
      const cached = await caches.default.match(CATALOG_CACHE_KEY);
      if (cached) {
        const parsed = await cached.json();
        if (parsed && Array.isArray(parsed.novels) && parsed.novels.length > 0) {
          this.applyCatalogData(parsed);
          return;
        }
      }
    } catch {
      // ignore Cache API errors
    }

    // 3. Static bundled catalog.json (built at deploy time)
    if (this.env.ASSETS) {
      try {
        const assetRes = await this.env.ASSETS.fetch(
          new Request("https://assets.local/catalog.json")
        );
        if (assetRes.ok) {
          const parsed = await assetRes.json();
          const hasData =
            parsed &&
            ((Array.isArray(parsed.novels) && parsed.novels.length > 0) ||
              (parsed.v === 2 &&
                ((parsed.head && parsed.head.length > 0) ||
                  (parsed.tail && parsed.tail.length > 0))));
          if (hasData) {
            this.applyCatalogData(parsed);
            return;
          }
        }
      } catch {
        // ignore static asset fallback errors
      }
    }

    // 4. Cold fallback: incremental sync within Worker subrequest budget
    await this.syncIncremental(MAX_SUBREQUESTS_PER_SYNC);
  }

  async persistCatalog(fullRecords) {
    const payload = {
      bucketId: this.bucketId,
      bucketMeta: this.bucketMeta,
      lastSyncedAt: this.lastSyncedAt,
      novels: fullRecords,
    };
    const body = JSON.stringify(payload);

    try {
      await caches.default.put(
        CATALOG_CACHE_KEY,
        new Response(body, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "public, max-age=3600",
          },
        })
      );
    } catch {
      // ignore
    }

    if (this.env.NOVELBOOK_KV) {
      await this.env.NOVELBOOK_KV.put("catalog:v1", body).catch(() => {});
    }
  }

  async fetchBucketMeta() {
    const res = await fetchWithTimeout(this.apiBase, this.hfToken, {}, 12000);
    if (!res.ok) throw new Error(`Bucket meta HTTP ${res.status}`);
    return res.json();
  }

  async fetchTreePaginated(dirPath = "", maxPages = 5) {
    const encoded = dirPath ? `/${encodeBucketPath(dirPath)}` : "";
    let nextUrl = `${this.apiBase}/tree${encoded}?recursive=false&limit=1000`;
    const all = [];
    let guard = 0;

    while (nextUrl && guard < maxPages) {
      guard++;
      const res = await fetchWithTimeout(nextUrl, this.hfToken, {}, 15000);
      if (!res.ok) {
        throw new Error(`Tree fetch failed (${res.status}) for ${dirPath || "/"}`);
      }
      const chunk = await res.json();
      if (Array.isArray(chunk)) all.push(...chunk);
      nextUrl = parseLinkNext(res.headers.get("link"));
    }
    return all;
  }


  async fetchNovelRecord(dirEntry) {
    const summary = summaryFromStoryFolder(dirEntry.path, {
      updatedAt: dirEntry.uploadedAt || null,
    });
    const infoUrl = `${this.resolveBase}/${encodeBucketPath(`${summary.folder}/info.json`)}`;

    let info = null;
    try {
      const res = await fetchWithTimeout(infoUrl, this.hfToken, {}, 12000);
      if (res.ok) info = await res.json();
    } catch {
      // Fallback to tree listing
    }

    let chapters = [];
    if (info && typeof info === "object") {
      chapters = applyInfoToSummary(summary, info);
    } else {
      const items = await this.fetchTreePaginated(summary.folder, 2);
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

    return { ...summary, chapters };
  }

  // Discovery within a subrequest budget: mapping.json is one request for
  // the whole catalog; root story folders are merged when budget allows.
  // Fallback tree scan stops as soon as the budget is spent, so the result
  // may be partial — the bundled catalog remains the primary path.
  async discoverSummaries(budget) {
    let used = 0;
    let summaries = null;
    try {
      used++;
      const res = await fetchWithTimeout(
        `${this.resolveBase}/${encodeBucketPath(MAPPING_PATH)}`,
        this.hfToken,
        {},
        20000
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
      }
    } catch {
      // fall through to tree scan
    }

    if (summaries && summaries.length > 0) {
      if (used < budget) {
        try {
          used++;
          const rootItems = await this.fetchTreePaginated("", 1);
          const knownTitles = new Set(
            summaries.map((x) => stripVietnameseAccents(x.title))
          );
          const knownFolders = new Set(summaries.map((x) => x.folder));
          for (const item of rootItems) {
            if (item.type !== "directory" || !isRootStoryDir(item.path)) continue;
            if (knownFolders.has(item.path)) continue;
            if (knownTitles.has(stripVietnameseAccents(item.path))) continue;
            summaries.push(
              summaryFromStoryFolder(item.path, { updatedAt: item.uploadedAt })
            );
          }
        } catch {
          // mapping alone is a full catalog
        }
      }
      return { summaries, used };
    }

    summaries = [];
    if (used < budget) {
      used++;
      const rootItems = await this.fetchTreePaginated("", 1).catch(() => []);
      for (const item of rootItems) {
        if (item.type === "directory" && isRootStoryDir(item.path)) {
          summaries.push(
            summaryFromStoryFolder(item.path, { updatedAt: item.uploadedAt })
          );
        }
      }
    }
    for (const group of TONGKHO_GROUPS) {
      if (used >= budget) break;
      used++;
      const genreDirs = (
        await this.fetchTreePaginated(`TongKho/${group}`, 1).catch(() => [])
      ).filter((i) => i.type === "directory");
      for (const genreDir of genreDirs) {
        if (used >= budget) break;
        used++;
        const storyDirs = (
          await this.fetchTreePaginated(genreDir.path, 1).catch(() => [])
        ).filter((i) => i.type === "directory");
        for (const dir of storyDirs) {
          summaries.push(
            summaryFromStoryFolder(dir.path, { updatedAt: dir.uploadedAt })
          );
        }
      }
    }
    return { summaries, used };
  }

  async syncIncremental(maxFetch = MAX_SUBREQUESTS_PER_SYNC) {
    this.syncing = true;
    this.syncError = null;
    try {
      const bucketMeta = await this.fetchBucketMeta().catch(() => null);
      this.bucketMeta = bucketMeta;

      const { summaries, used } = await this.discoverSummaries(maxFetch);
      const ordered = buildCanonicalRecords(summaries);

      // Spend the remaining subrequest budget enriching a small head so
      // featured/rankings have real data; the rest stay as tail tuples.
      const headBudget = Math.max(0, maxFetch - used - 1);
      const headDirs = ordered.slice(0, headBudget);
      const tail = ordered.slice(headBudget);
      const fetched = await mapWithConcurrency(headDirs, 8, async (summary) => {
        const record = await this.fetchNovelRecord({
          path: summary.folder,
          uploadedAt: summary.updatedAt,
        }).catch(() => null);
        if (!record) return summary;
        const { chapters, ...enriched } = record;
        return { ...enriched, slug: summary.slug };
      });

      const tagCounts = new Map();
      const statusCounts = {};
      let vi = 0;
      let zh = 0;
      for (const n of [...fetched, ...tail]) {
        statusCounts[n.status] = (statusCounts[n.status] || 0) + 1;
        if (n.language === "zh") zh++;
        else vi++;
        for (const t of n.tags || []) {
          tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
        }
      }

      this.lastSyncedAt = new Date().toISOString();
      this.applyCatalogData({
        v: 2,
        bucketMeta: this.bucketMeta,
        lastSyncedAt: this.lastSyncedAt,
        totalCount: ordered.length,
        facets: {
          statuses: statusCounts,
          tags: Array.from(tagCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 24)
            .map(([name, count]) => ({ name, count })),
          languages: { vi, zh },
        },
        featured: fetched
          .filter((n) => n.hasCover && n.description && n.description.length > 60)
          .sort((a, b) => b.chapterCount - a.chapterCount)
          .slice(0, 6),
        rankings: [...fetched]
          .sort((a, b) => b.chapterCount - a.chapterCount)
          .slice(0, 10),
        head: fetched,
        tail: tail.map((n) => [n.folder, n.slug, n.updatedAt || ""]),
      });

      return {
        novelCount: ordered.length,
        fetchedCount: fetched.filter((n) => n.enriched).length,
      };
    } catch (err) {
      this.syncError = err.message;
      throw err;
    } finally {
      this.syncing = false;
    }
  }

  getStatus() {
    const withCover = this.novels.filter((n) => n.hasCover).length;
    const totalChapters = this.novels.reduce(
      (sum, n) => sum + (n.chapterCount || 0),
      0
    );
    return {
      bucketId: this.bucketId,
      bucketUrl: `https://huggingface.co/buckets/${this.bucketId}`,
      novelCount: this.novels.length + this.tailTuples.length,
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
    const safeLimit = Math.min(Math.max(Number(limit) || 24, 1), 200);
    const hasQuery = Boolean(q && q.trim());
    const hasTagOrCoverFilter =
      (tag && tag !== "all") ||
      hasCover === "true" ||
      hasCover === "1" ||
      (lang && lang !== "all") ||
      (status && status !== "all" && status !== "Đang cập nhật");

    // Fast path for default unfiltered browsing (page 1..N across all 23k+ novels in <1ms)
    if (!hasQuery && !hasTagOrCoverFilter && sort === "updated") {
      const headSorted = [...this.novels].sort((a, b) => {
        if (a.hasCover !== b.hasCover) return a.hasCover ? -1 : 1;
        const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
        const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
        if (tB !== tA) return tB - tA;
        return b.chapterCount - a.chapterCount;
      });

      const total = headSorted.length + this.tailTuples.length;
      const totalPages = Math.max(1, Math.ceil(total / safeLimit));
      const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
      const start = (safePage - 1) * safeLimit;
      const end = start + safeLimit;

      const items = [];
      for (let i = start; i < end && i < total; i++) {
        if (i < headSorted.length) {
          items.push(headSorted[i]);
        } else {
          items.push(this.inflateTuple(this.tailTuples[i - headSorted.length]));
        }
      }

      return {
        items,
        featured: this.precomputedFeatured || [],
        rankings: this.precomputedRankings || [],
        pagination: { page: safePage, limit: safeLimit, total, totalPages },
        facets: this.precomputedFacets || {
          statuses: {},
          tags: [],
          languages: { vi: total, zh: 0 },
        },
      };
    }

    let filtered = this.novels;

    if (hasQuery) {
      const needle = stripVietnameseAccents(q.trim());
      const headMatches = this.novels.filter((n) => {
        const key =
          n.searchKey ||
          (n.searchKey = stripVietnameseAccents(
            `${n.title} ${n.author} ${n.folder}`
          ));
        return key.includes(needle);
      });
      const tailMatches = [];
      for (let i = 0; i < this.tailTuples.length && tailMatches.length < 100; i++) {
        const t = this.tailTuples[i];
        if (
          t[1].includes(needle) ||
          stripVietnameseAccents(t[0]).includes(needle)
        ) {
          tailMatches.push(this.inflateTuple(t));
        }
      }
      filtered = [...headMatches, ...tailMatches];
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

    const total = sorted.length;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(Number(page) || 1, 1), totalPages);
    const start = (safePage - 1) * safeLimit;
    const items = sorted.slice(start, start + safeLimit);

    return {
      items,
      featured: this.precomputedFeatured || [],
      rankings: this.precomputedRankings || [],
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
      },
      facets: this.precomputedFacets || {
        statuses: {},
        tags: [],
        languages: { vi: total, zh: 0 },
      },
    };
  }

  async ensureChaptersForSlug(slug, ctx) {
    const existing = this.chaptersBySlug.get(slug);
    if (existing && existing.length > 0) return existing;

    const summary = this.findBySlug(slug);
    if (!summary) return [];

    const cacheKey = new Request(
      `https://cache.novelbook.internal/details/${encodeURIComponent(slug)}`
    );
    try {
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        const chapters = await cached.json();
        if (Array.isArray(chapters) && chapters.length > 0) {
          this.chaptersBySlug.set(slug, chapters);
          return chapters;
        }
      }
    } catch {
      // ignore cache errors
    }

    const record = await this.fetchNovelRecord({
      path: summary.folder,
      uploadedAt: summary.updatedAt,
    });
    const chapters = record?.chapters || [];
    if (record) {
      const { chapters: _drop, slug: _slug, ...enriched } = record;
      Object.assign(summary, enriched, { slug });
    }
    if (this.chaptersBySlug.size >= 50) {
      const oldest = this.chaptersBySlug.keys().next().value;
      this.chaptersBySlug.delete(oldest);
    }
    this.chaptersBySlug.set(slug, chapters);
    if (ctx && chapters.length > 0) {
      ctx.waitUntil(
        caches.default.put(
          cacheKey,
          new Response(JSON.stringify(chapters), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=3600",
            },
          })
        )
      );
    }
    return chapters;
  }

  async getNovelDetail(slug, ctx) {
    const summary = this.findBySlug(slug);
    if (!summary) return null;
    const chapters = await this.ensureChaptersForSlug(slug, ctx);
    return {
      ...summary,
      hfUrl: `https://huggingface.co/buckets/${this.bucketId}/tree/${encodeBucketPath(
        summary.folder
      )}`,
      chapters,
    };
  }

  async getCoverResponse(slug, ctx) {
    const summary = this.findBySlug(slug);
    if (!summary) return null;

    const coverFile = summary.coverFile || "cover.png";
    const coverUrl = `${this.resolveBase}/${encodeBucketPath(
      `${summary.folder}/${coverFile}`
    )}`;
    const cacheKey = new Request(
      `https://cache.novelbook.internal/covers/${encodeURIComponent(slug)}`
    );

    const cached = await caches.default.match(cacheKey);
    if (cached) return cached;

    const res = await fetchWithTimeout(coverUrl, this.hfToken, {}, 15000);
    if (!res.ok) {
      if (res.status === 404) summary.hasCover = false;
      return null;
    }

    const response = new Response(res.body, {
      headers: {
        "Content-Type": res.headers.get("content-type") || "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    });
    ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
    return response;
  }

  async getChapterContent(slug, indexInput, ctx) {
    const summary = this.findBySlug(slug);
    if (!summary) return null;
    const chapters = await this.ensureChaptersForSlug(slug, ctx);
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

    const cacheKey = new Request(
      `https://cache.novelbook.internal/chapters/${encodeURIComponent(
        slug
      )}/${chapterMeta.index}`
    );

    let text = null;
    const cached = await caches.default.match(cacheKey);
    if (cached) {
      text = await cached.text();
    } else {
      const chapterUrl = `${this.resolveBase}/${encodeBucketPath(
        `${summary.folder}/${chapterMeta.file}`
      )}`;
      const res = await fetchWithTimeout(chapterUrl, this.hfToken, {}, 20000);
      if (!res.ok) {
        throw new Error(`HF bucket returned ${res.status} for chapter`);
      }
      const raw = await res.text();
      text = cleanChapterContent(raw);
      ctx.waitUntil(
        caches.default.put(
          cacheKey,
          new Response(text, {
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "public, max-age=3600",
            },
          })
        )
      );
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
