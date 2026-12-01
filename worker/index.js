import { WorkerBucketStore } from "./bucketStore.js";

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

const memoryLibrary = new Map();
let cachedStore = null;

function getStore(env) {
  if (!cachedStore) {
    cachedStore = new WorkerBucketStore(env);
  }
  return cachedStore;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function getReaderId(request) {
  const raw = request.headers.get("x-reader-id") || "default";
  const cleaned = String(raw)
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 64);
  return cleaned || "default";
}

async function getReaderState(env, readerId) {
  if (env.NOVELBOOK_KV) {
    try {
      const saved = await env.NOVELBOOK_KV.get(`library:${readerId}`, "json");
      if (saved && typeof saved === "object") {
        return {
          bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [],
          history: Array.isArray(saved.history) ? saved.history : [],
          settings: { ...DEFAULT_READER_SETTINGS, ...(saved.settings || {}) },
        };
      }
    } catch {
      // fall through
    }
  }

  if (!memoryLibrary.has(readerId)) {
    memoryLibrary.set(readerId, {
      bookmarks: [],
      history: [],
      settings: { ...DEFAULT_READER_SETTINGS },
    });
  }
  return memoryLibrary.get(readerId);
}

async function saveReaderState(env, readerId, state) {
  memoryLibrary.set(readerId, state);
  if (env.NOVELBOOK_KV) {
    await env.NOVELBOOK_KV.put(
      `library:${readerId}`,
      JSON.stringify(state)
    ).catch(() => {});
  }
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response("Not Found", { status: 404 });
    }

    const method = request.method.toUpperCase();

    // POST /api/auth/verify
    if (pathname === "/api/auth/verify" && method === "POST") {
      const body = await readJsonBody(request);
      const expected = env.WEB_PASS || "NOVELBOOKWEBTRUYEN";
      const submitted =
        typeof body?.password === "string" ? body.password.trim() : "";
      if (!submitted || submitted !== expected) {
        return jsonResponse({ ok: false, error: "Mật khẩu không đúng" }, 401);
      }
      return jsonResponse({ ok: true });
    }

    // Library write/delete/settings routes don't need full catalog loaded
    const readerId = getReaderId(request);

    if (pathname === "/api/library/bookmark" && method === "POST") {
      const { slug, bookmarked } = await readJsonBody(request);
      if (!slug) {
        return jsonResponse({ error: "Truyện không tồn tại" }, 404);
      }
      const state = await getReaderState(env, readerId);
      const exists = state.bookmarks.includes(slug);
      const shouldBookmark =
        typeof bookmarked === "boolean" ? bookmarked : !exists;

      if (shouldBookmark && !exists) {
        state.bookmarks.unshift(slug);
      } else if (!shouldBookmark && exists) {
        state.bookmarks = state.bookmarks.filter((s) => s !== slug);
      }
      await saveReaderState(env, readerId, state);
      return jsonResponse({
        bookmarked: shouldBookmark,
        bookmarks: state.bookmarks,
      });
    }

    if (pathname === "/api/library/progress" && method === "POST") {
      const { slug, chapterIndex, chapterTitle, scrollRatio } =
        await readJsonBody(request);
      if (!slug) {
        return jsonResponse({ error: "Truyện không tồn tại" }, 404);
      }
      const state = await getReaderState(env, readerId);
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
      await saveReaderState(env, readerId, state);
      return jsonResponse({ ok: true, entry });
    }

    const delHistoryMatch = pathname.match(/^\/api\/library\/history\/([^/]+)$/);
    if (delHistoryMatch && method === "DELETE") {
      const slug = decodeURIComponent(delHistoryMatch[1]);
      const state = await getReaderState(env, readerId);
      state.history = state.history.filter((h) => h.slug !== slug);
      await saveReaderState(env, readerId, state);
      return jsonResponse({ ok: true, history: state.history });
    }

    if (pathname === "/api/library/settings" && method === "PUT") {
      const nextSettings = await readJsonBody(request);
      const state = await getReaderState(env, readerId);
      state.settings = {
        ...DEFAULT_READER_SETTINGS,
        ...state.settings,
        ...nextSettings,
      };
      await saveReaderState(env, readerId, state);
      return jsonResponse({ ok: true, settings: state.settings });
    }

    const store = getStore(env);
    await store.ensureLoaded();

    // GET /api/health
    if (pathname === "/api/health" && method === "GET") {
      return jsonResponse({ ok: true, ...store.getStatus() });
    }

    // POST /api/sync
    if (pathname === "/api/sync" && method === "POST") {
      try {
        const wait =
          url.searchParams.get("wait") === "1" ||
          url.searchParams.get("wait") === "true";
        if (wait) {
          const result = await store.syncIncremental();
          return jsonResponse({ ok: true, ...result, ...store.getStatus() });
        }
        ctx.waitUntil(store.syncIncremental().catch(() => {}));
        return jsonResponse({ ok: true, started: true, ...store.getStatus() });
      } catch (err) {
        return jsonResponse({ ok: false, error: err.message }, 502);
      }
    }

    // GET /api/novels
    if (pathname === "/api/novels" && method === "GET") {
      const result = store.listNovels({
        q: url.searchParams.get("q") || "",
        status: url.searchParams.get("status") || "all",
        lang: url.searchParams.get("lang") || "all",
        hasCover: url.searchParams.get("hasCover") || "all",
        tag: url.searchParams.get("tag") || "",
        sort: url.searchParams.get("sort") || "updated",
        page: url.searchParams.get("page") || 1,
        limit: url.searchParams.get("limit") || 24,
      });
      return jsonResponse({
        ...result,
        syncing: store.syncing,
        lastSyncedAt: store.lastSyncedAt,
      });
    }

    // Novel routes: /api/novels/:slug[/cover|/chapters/:index]
    const novelMatch = pathname.match(/^\/api\/novels\/([^/]+)(?:\/(.*))?$/);
    if (novelMatch) {
      const slug = decodeURIComponent(novelMatch[1]);
      const rest = novelMatch[2] || "";

      if (rest === "" && method === "GET") {
        const detail = await store.getNovelDetail(slug, ctx);
        if (!detail) {
          return jsonResponse({ error: "Không tìm thấy truyện" }, 404);
        }
        return jsonResponse(detail);
      }

      if (rest === "cover" && method === "GET") {
        try {
          const coverRes = await store.getCoverResponse(slug, ctx);
          if (!coverRes) {
            return jsonResponse({ error: "Truyện chưa có ảnh bìa" }, 404);
          }
          return coverRes;
        } catch (err) {
          return jsonResponse({ error: err.message }, 502);
        }
      }

      const chapterMatch = rest.match(/^chapters\/([^/]+)$/);
      if (chapterMatch && method === "GET") {
        try {
          const idx = decodeURIComponent(chapterMatch[1]);
          const result = await store.getChapterContent(slug, idx, ctx);
          if (!result) {
            return jsonResponse({ error: "Không tìm thấy truyện" }, 404);
          }
          if (result.error === "NOVEL_EMPTY") {
            return jsonResponse({ error: "Truyện chưa có chương nào" }, 404);
          }
          if (result.error === "CHAPTER_NOT_FOUND") {
            return jsonResponse({ error: "Không tìm thấy chương này" }, 404);
          }
          return jsonResponse(result, 200, {
            "Cache-Control": "public, max-age=3600",
          });
        } catch (err) {
          return jsonResponse(
            { error: `Không thể tải chương: ${err.message}` },
            502
          );
        }
      }
    }

    if (pathname === "/api/library" && method === "GET") {
      const state = await getReaderState(env, readerId);
      const enrichedHistory = state.history
        .map((h) => {
          const novel = store.findBySlug(h.slug);
          return novel ? { ...h, novel } : null;
        })
        .filter(Boolean);
      const bookmarkedNovels = state.bookmarks
        .map((slug) => store.findBySlug(slug))
        .filter(Boolean);

      return jsonResponse({
        bookmarks: state.bookmarks,
        bookmarkedNovels,
        history: enrichedHistory,
        settings: state.settings,
      });
    }

    return jsonResponse({ error: "Not Found" }, 404);
  },
};
