import { useCallback, useEffect, useState } from "react";
import {
  fetchHealth,
  fetchLibrary,
  removeHistoryApi,
  saveProgressApi,
  saveSettingsApi,
  toggleBookmarkApi,
  triggerSync,
} from "./api";
import { LibraryView } from "./components/LibraryView";
import { NovelDetailView } from "./components/NovelDetailView";
import { ReaderView } from "./components/ReaderView";
import { ShelfDrawer } from "./components/ShelfDrawer";
import type { BucketStatus, LibraryState, ReaderSettings } from "./types";

type RouteState =
  | { view: "home"; search?: string; tag?: string }
  | { view: "novel"; slug: string }
  | { view: "reader"; slug: string; chapterIndex: number };

const UI_THEME_KEY = "novelbook_ui_theme";

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: "sepia",
  fontFamily: "lora",
  fontSize: 19,
  lineHeight: 1.85,
  maxWidth: "medium",
  textAlign: "left",
  paragraphSpacing: "normal",
  indentFirstLine: false,
};

const EMPTY_LIBRARY: LibraryState = {
  bookmarks: [],
  bookmarkedNovels: [],
  history: [],
  settings: DEFAULT_SETTINGS,
};

function parseRouteFromLocation(): RouteState {
  const path = window.location.pathname;
  const readerMatch = path.match(/^\/truyen\/([^/]+)\/chuong\/(\d+)\/?$/);
  if (readerMatch) {
    return {
      view: "reader",
      slug: decodeURIComponent(readerMatch[1]),
      chapterIndex: parseInt(readerMatch[2], 10),
    };
  }
  const novelMatch = path.match(/^\/truyen\/([^/]+)\/?$/);
  if (novelMatch) {
    return {
      view: "novel",
      slug: decodeURIComponent(novelMatch[1]),
    };
  }
  const params = new URLSearchParams(window.location.search);
  return {
    view: "home",
    search: params.get("q") || "",
    tag: params.get("tag") || "all",
  };
}

function getInitialUiTheme(): "dark" | "light" {
  try {
    const saved = localStorage.getItem(UI_THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore
  }
  return "dark";
}

export function App() {
  const [route, setRoute] = useState<RouteState>(parseRouteFromLocation);
  const [uiTheme, setUiTheme] = useState<"dark" | "light">(getInitialUiTheme);
  const [health, setHealth] = useState<BucketStatus | null>(null);
  const [library, setLibrary] = useState<LibraryState>(EMPTY_LIBRARY);
  const [syncing, setSyncing] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);

  const toggleUiTheme = () => {
    setUiTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(UI_THEME_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const navigate = useCallback((next: RouteState) => {
    let url = "/";
    if (next.view === "novel") {
      url = `/truyen/${encodeURIComponent(next.slug)}`;
    } else if (next.view === "reader") {
      url = `/truyen/${encodeURIComponent(next.slug)}/chuong/${next.chapterIndex}`;
    } else {
      const qs = new URLSearchParams();
      if (next.search) qs.set("q", next.search);
      if (next.tag && next.tag !== "all") qs.set("tag", next.tag);
      const qStr = qs.toString();
      if (qStr) url = `/?${qStr}`;
    }
    window.history.pushState(null, "", url);
    setRoute(next);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseRouteFromLocation());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const refreshHealthAndLibrary = useCallback(async () => {
    try {
      const [h, lib] = await Promise.all([fetchHealth(), fetchLibrary()]);
      setHealth(h);
      setLibrary(lib);
      return h;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let timer: number | null = null;
    refreshHealthAndLibrary().then((h) => {
      if (h?.syncing) {
        timer = window.setInterval(async () => {
          const updated = await refreshHealthAndLibrary();
          if (updated && !updated.syncing && timer) {
            window.clearInterval(timer);
            timer = null;
          }
        }, 2000);
      }
    });
    return () => {
      if (timer) window.clearInterval(timer);
    };
  }, [refreshHealthAndLibrary]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const next = await triggerSync(true);
      setHealth(next);
      const lib = await fetchLibrary();
      setLibrary(lib);
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleBookmark = async (slug: string) => {
    try {
      await toggleBookmarkApi(slug);
      const lib = await fetchLibrary();
      setLibrary(lib);
    } catch {
      // ignore transient error
    }
  };

  const handleSaveProgress = useCallback(
    async (payload: {
      slug: string;
      chapterIndex: number;
      chapterTitle: string;
      scrollRatio: number;
    }) => {
      try {
        await saveProgressApi(payload);
        const lib = await fetchLibrary();
        setLibrary(lib);
      } catch {
        // ignore transient error
      }
    },
    []
  );

  const handleRemoveHistory = async (slug: string) => {
    await removeHistoryApi(slug);
    const lib = await fetchLibrary();
    setLibrary(lib);
  };

  const handleUpdateSettings = async (patch: Partial<ReaderSettings>) => {
    setLibrary((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
    try {
      await saveSettingsApi(patch);
    } catch {
      // ignore
    }
  };

  return (
    <>
      {route.view === "home" && (
        <LibraryView
          uiTheme={uiTheme}
          onToggleUiTheme={toggleUiTheme}
          health={health}
          library={library}
          syncing={syncing}
          onSync={handleSync}
          onOpenNovel={(slug) => navigate({ view: "novel", slug })}
          onReadChapter={(slug, chapterIndex) =>
            navigate({ view: "reader", slug, chapterIndex })
          }
          onToggleBookmark={handleToggleBookmark}
          onOpenShelf={() => setShelfOpen(true)}
          initialSearch={route.search || ""}
          initialTag={route.tag || "all"}
        />
      )}

      {route.view === "novel" && (
        <NovelDetailView
          uiTheme={uiTheme}
          onToggleUiTheme={toggleUiTheme}
          slug={route.slug}
          library={library}
          onBack={() => navigate({ view: "home" })}
          onFilterTag={(tag) => navigate({ view: "home", tag })}
          onSearchAuthor={(author) => navigate({ view: "home", search: author })}
          onReadChapter={(slug, chapterIndex) =>
            navigate({ view: "reader", slug, chapterIndex })
          }
          onToggleBookmark={handleToggleBookmark}
        />
      )}

      {route.view === "reader" && (
        <ReaderView
          slug={route.slug}
          chapterIndex={route.chapterIndex}
          settings={library.settings}
          bookmarked={library.bookmarks.includes(route.slug)}
          onUpdateSettings={handleUpdateSettings}
          onToggleBookmark={() => handleToggleBookmark(route.slug)}
          onSaveProgress={handleSaveProgress}
          onNavigateChapter={(chapterIndex) =>
            navigate({ view: "reader", slug: route.slug, chapterIndex })
          }
          onBackToDetail={() => navigate({ view: "novel", slug: route.slug })}
        />
      )}

      <ShelfDrawer
        uiTheme={uiTheme}
        open={shelfOpen}
        onClose={() => setShelfOpen(false)}
        library={library}
        onOpenNovel={(slug) => navigate({ view: "novel", slug })}
        onReadChapter={(slug, chapterIndex) =>
          navigate({ view: "reader", slug, chapterIndex })
        }
        onToggleBookmark={handleToggleBookmark}
        onRemoveHistory={handleRemoveHistory}
      />
    </>
  );
}

export default App;
