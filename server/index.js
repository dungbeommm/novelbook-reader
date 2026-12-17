import compression from "compression";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { BucketService } from "./bucketService.js";
import { LibraryStore } from "./libraryStore.js";

const PORT = Number(process.env.PORT || 3000);
const DIST_DIR = path.resolve(process.cwd(), "dist");
const WEB_ACCESS_PASS = process.env.WEB_PASS || "NOVELBOOKWEBTRUYEN";

const app = express();
const bucketService = new BucketService();
const libraryStore = new LibraryStore();

app.use(compression());
app.use(express.json({ limit: "256kb" }));

function getReaderId(req) {
  return req.header("x-reader-id") || "default";
}

// Verify web access password
app.post("/api/auth/verify", (req, res) => {
  const submitted =
    typeof req.body?.password === "string" ? req.body.password.trim() : "";
  if (!submitted || submitted !== WEB_ACCESS_PASS) {
    return res.status(401).json({ ok: false, error: "Mật khẩu không đúng" });
  }
  res.json({ ok: true });
});

// Health & Bucket sync status
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    ...bucketService.getStatus(),
  });
});

// Trigger manual live re-sync from Hugging Face bucket
app.post("/api/sync", async (req, res) => {
  try {
    const wait = req.query.wait === "1" || req.query.wait === "true";
    if (wait) {
      const result = await bucketService.syncCatalog(true);
      res.json({ ok: true, ...result, ...bucketService.getStatus() });
    } else {
      bucketService.syncCatalog(true).catch((err) => {
        console.error("[API /api/sync] error:", err.message);
      });
      res.json({ ok: true, started: true, ...bucketService.getStatus() });
    }
  } catch (err) {
    res.status(502).json({ ok: false, error: err.message });
  }
});

// List & filter novels
app.get("/api/novels", (req, res) => {
  const result = bucketService.listNovels({
    q: req.query.q,
    status: req.query.status,
    lang: req.query.lang,
    hasCover: req.query.hasCover,
    tag: req.query.tag,
    sort: req.query.sort,
    page: req.query.page,
    limit: req.query.limit,
  });
  res.json({
    ...result,
    syncing: bucketService.syncing,
    lastSyncedAt: bucketService.lastSyncedAt,
  });
});

// Novel detail + table of contents (info.json fetched lazily per novel)
app.get("/api/novels/:slug", async (req, res) => {
  try {
    const detail = await bucketService.getNovelDetail(req.params.slug);
    if (!detail) {
      return res.status(404).json({ error: "Không tìm thấy truyện" });
    }
    res.json(detail);
  } catch (err) {
    res.status(502).json({ error: `Không thể tải truyện: ${err.message}` });
  }
});

// Proxy & cache cover.png from HF bucket
app.get("/api/novels/:slug/cover", async (req, res) => {
  try {
    const cover = await bucketService.getCoverBuffer(req.params.slug);
    if (!cover) {
      return res.status(404).json({ error: "Truyện chưa có ảnh bìa" });
    }
    res.setHeader("Content-Type", cover.contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(cover.buffer);
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

// Fetch chapter content directly from HF bucket (cached)
app.get("/api/novels/:slug/chapters/:index", async (req, res) => {
  try {
    const result = await bucketService.getChapterContent(
      req.params.slug,
      req.params.index
    );
    if (!result) {
      return res.status(404).json({ error: "Không tìm thấy truyện" });
    }
    if (result.error === "NOVEL_EMPTY") {
      return res.status(404).json({ error: "Truyện chưa có chương nào" });
    }
    if (result.error === "CHAPTER_NOT_FOUND") {
      return res.status(404).json({ error: "Không tìm thấy chương này" });
    }
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.json(result);
  } catch (err) {
    res.status(502).json({ error: `Không thể tải chương: ${err.message}` });
  }
});

// User bookshelf, reading history & reader settings persisted on backend
app.get("/api/library", (req, res) => {
  const state = libraryStore.getReaderState(getReaderId(req));
  const enrichedHistory = state.history
    .map((h) => {
      const novel = bucketService.bySlug.get(h.slug);
      return novel ? { ...h, novel } : null;
    })
    .filter(Boolean);
  const bookmarkedNovels = state.bookmarks
    .map((slug) => bucketService.bySlug.get(slug))
    .filter(Boolean);

  res.json({
    bookmarks: state.bookmarks,
    bookmarkedNovels,
    history: enrichedHistory,
    settings: state.settings,
  });
});

app.post("/api/library/bookmark", async (req, res) => {
  const { slug, bookmarked } = req.body || {};
  if (!slug || !bucketService.bySlug.has(slug)) {
    return res.status(404).json({ error: "Truyện không tồn tại" });
  }
  const result = await libraryStore.toggleBookmark(
    getReaderId(req),
    slug,
    bookmarked
  );
  res.json(result);
});

app.post("/api/library/progress", async (req, res) => {
  const { slug, chapterIndex, chapterTitle, scrollRatio } = req.body || {};
  if (!slug || !bucketService.bySlug.has(slug)) {
    return res.status(404).json({ error: "Truyện không tồn tại" });
  }
  const entry = await libraryStore.saveProgress(getReaderId(req), {
    slug,
    chapterIndex,
    chapterTitle,
    scrollRatio,
  });
  res.json({ ok: true, entry });
});

app.delete("/api/library/history/:slug", async (req, res) => {
  const history = await libraryStore.removeHistory(
    getReaderId(req),
    req.params.slug
  );
  res.json({ ok: true, history });
});

app.put("/api/library/settings", async (req, res) => {
  const settings = await libraryStore.saveSettings(
    getReaderId(req),
    req.body || {}
  );
  res.json({ ok: true, settings });
});

// Serve built frontend (dist/) if available
if (fs.existsSync(DIST_DIR)) {
  app.use(
    "/assets",
    express.static(path.join(DIST_DIR, "assets"), { maxAge: "365d", immutable: true })
  );
  app.use(express.static(DIST_DIR, { maxAge: 0, etag: true }));
  app.get("/{*path}", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.join(DIST_DIR, "index.html"));
  });
}

async function start() {
  await Promise.all([bucketService.init(), libraryStore.init()]);
  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `[NovelBook] Backend running at http://0.0.0.0:${PORT} (bucket: ${bucketService.bucketId})`
    );
  });
}

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
