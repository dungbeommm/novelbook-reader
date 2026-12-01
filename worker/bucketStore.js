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
    this.bySlug = new Map();
    this.byFolder = new Map();
    this.chaptersBySlug = new Map();
    this.bucketMeta = null;
    this.lastSyncedAt = null;
    this.syncing = false;
    this.syncError = null;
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
          if (parsed && Array.isArray(parsed.novels) && parsed.novels.length > 0) {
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

  async checkCoverExists(folder) {
    const coverUrl = `${this.resolveBase}/${encodeBucketPath(`${folder}/cover.png`)}`;
    try {
      const res = await fetchWithTimeout(
        coverUrl,
        this.hfToken,
        { method: "HEAD" },
        8000
      );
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
      const res = await fetchWithTimeout(infoUrl, this.hfToken, {}, 12000);
      if (res.ok) {
        info = await res.json();
      }
    } catch {
      // Fallback to tree listing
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
      const items = await this.fetchTreePaginated(folder, 2);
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

  async syncIncremental(maxFetch = MAX_SUBREQUESTS_PER_SYNC) {
    this.syncing = true;
    this.syncError = null;
    try {
      const [bucketMeta, rootItems] = await Promise.all([
        this.fetchBucketMeta().catch(() => null),
        this.fetchTreePaginated("", 3),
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
      const toFetch = [];
      const kept = [];

      for (const dir of storyDirs) {
        const cached = existingByFolder.get(dir.path);
        if (
          cached &&
          cached.updatedAt &&
          dir.uploadedAt &&
          cached.updatedAt === dir.uploadedAt &&
          cached.chapterCount > 0
        ) {
          kept.push(cached);
        } else if (toFetch.length < maxFetch) {
          toFetch.push(dir);
        } else if (cached) {
          kept.push(cached);
        }
      }

      const fetched = await mapWithConcurrency(toFetch, 8, (dir) =>
        this.fetchNovelRecord(dir).catch(() => null)
      );

      const validRecords = buildCanonicalRecords([...kept, ...fetched]);
      this.lastSyncedAt = new Date().toISOString();
      this.applyCatalogData({
        bucketMeta: this.bucketMeta,
        lastSyncedAt: this.lastSyncedAt,
        novels: validRecords,
      });
      await this.persistCatalog(validRecords);

      return {
        novelCount: validRecords.length,
        fetchedCount: fetched.filter(Boolean).length,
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
      filtered = filtered.filter((n) => {
        const key =
          n.searchKey ||
          (n.searchKey = stripVietnameseAccents(
            `${n.title} ${n.author} ${n.folder}`
          ));
        return key.includes(needle);
      });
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

    const featured = this.novels
      .filter((n) => n.hasCover && n.description && n.description.length > 60)
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 6);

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

  async ensureChaptersForSlug(slug, ctx) {
    const existing = this.chaptersBySlug.get(slug);
    if (existing && existing.length > 0) return existing;

    const summary = this.bySlug.get(slug);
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
    const summary = this.bySlug.get(slug);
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
    const summary = this.bySlug.get(slug);
    if (!summary || !summary.hasCover) return null;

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
    if (!res.ok) return null;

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
    const summary = this.bySlug.get(slug);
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
