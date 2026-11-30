import { useCallback, useEffect, useState } from "react";
import {
  fetchHealth,
  fetchLibrary,
  fetchNovels,
  removeHistoryApi,
  saveProgressApi,
  saveSettingsApi,
  toggleBookmarkApi,
  triggerSync,
} from "./api";
import { CatalogView } from "./components/CatalogView";
import { LibraryView } from "./components/LibraryView";
import { LoginGate } from "./components/LoginGate";
import { NovelDetailView } from "./components/NovelDetailView";
import { ReaderView } from "./components/ReaderView";
import { ShelfDrawer } from "./components/ShelfDrawer";
import { TopNavbar } from "./components/TopNavbar";
import type { BucketStatus, LibraryState, ReaderSettings } from "./types";
import {
  applyAccentPaletteToRoot,
  buildAdaptivePalette,
  DEFAULT_ACCENT_SEED,
  type CoverHueSeed,
} from "./utils/coverTheme";
import {
  buildRouteUrl,
  parseRoute,
  type CatalogRouteParams,
  type RouteState,
} from "./utils/routes";

const UI_THEME_KEY = "novelbook_ui_theme";
const ACCESS_PASS_KEY = "novelbook_access_granted";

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
  return parseRoute(window.location.pathname, window.location.search);
}

function getInitialUiTheme(): "dark" | "light" {
  try {
    const saved = localStorage.getItem(UI_THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore
  }
  return "light";
}

export function App() {
  const [isUnlocked, setIsUnlocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ACCESS_PASS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [route, setRoute] = useState<RouteState>(parseRouteFromLocation);
  const [uiTheme, setUiTheme] = useState<"dark" | "light">(getInitialUiTheme);
  const [health, setHealth] = useState<BucketStatus | null>(null);
  const [library, setLibrary] = useState<LibraryState>(EMPTY_LIBRARY);
  const [globalTags, setGlobalTags] = useState<
    Array<{ name: string; count: number }>
  >([]);
  const [catalogSearch, setCatalogSearch] = useState(
    () => (route.view === "catalog" ? route.search || "" : "")
  );
  const [syncing, setSyncing] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [accentSeed, setAccentSeed] =
    useState<CoverHueSeed>(DEFAULT_ACCENT_SEED);

  useEffect(() => {
    const palette = buildAdaptivePalette(accentSeed, uiTheme === "dark");
    applyAccentPaletteToRoot(palette);
  }, [accentSeed, uiTheme]);

  useEffect(() => {
    if (route.view === "catalog") {
      setAccentSeed(DEFAULT_ACCENT_SEED);
    }
  }, [route.view]);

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
    const url = buildRouteUrl(next);
    window.history.pushState(null, "", url);
    setRoute(next);
    if (next.view === "catalog") {
      setCatalogSearch(next.search || "");
    } else if (next.view === "home") {
      setCatalogSearch("");
    }
    window.scrollTo({ top: 0 });
  }, []);

  const openCatalog = useCallback(
    (params: CatalogRouteParams = {}) => {
      navigate({
        view: "catalog",
        search: params.search || "",
        tag: params.tag || "all",
        status: params.status || "all",
        lang: params.lang || "all",
        sort: params.sort || "updated",
      });
    },
    [navigate]
  );

  useEffect(() => {
    const onPop = () => {
      const parsed = parseRouteFromLocation();
      setRoute(parsed);
      setCatalogSearch(parsed.view === "catalog" ? parsed.search || "" : "");
    };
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
    if (!isUnlocked) return;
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
  }, [isUnlocked, refreshHealthAndLibrary]);

  // Ensure genre menu tags are always loaded even when opening /truyen/:slug directly
  useEffect(() => {
    if (!isUnlocked) return;
    let active = true;
    fetchNovels({ page: 1, limit: 1 })
      .then((res) => {
        if (active && res.facets?.tags?.length) {
          setGlobalTags(res.facets.tags);
        }
      })
      .catch(() => {
        // ignore transient fetch errors
      });
    return () => {
      active = false;
    };
  }, [isUnlocked, health?.lastSyncedAt]);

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

  const showTopNavbar = route.view !== "reader";

  if (!isUnlocked) {
    return (
      <LoginGate
        uiTheme={uiTheme}
        onToggleUiTheme={toggleUiTheme}
        onSuccess={() => {
          try {
            localStorage.setItem(ACCESS_PASS_KEY, "1");
          } catch {
            // ignore
          }
          setIsUnlocked(true);
        }}
      />
    );
  }

  return (
    <div
      className={
        uiTheme === "dark"
          ? "min-h-screen bg-[#0F0F11] text-zinc-100"
          : "min-h-screen bg-[#FBFBF9] text-stone-900"
      }
    >
      {/* Persistent Fixed Navbar — visible on Home, Catalog, and Novel Detail; hidden only in Reader */}
      {showTopNavbar && (
        <TopNavbar
          uiTheme={uiTheme}
          activePage={route.view === "catalog" ? "catalog" : route.view === "novel" ? "novel" : "home"}
          activeStatus={route.view === "catalog" ? route.status : undefined}
          activeTag={route.view === "catalog" ? route.tag : undefined}
          health={health}
          library={library}
          tags={globalTags}
          syncing={syncing}
          searchValue={catalogSearch}
          onSearchChange={(q) => {
            setCatalogSearch(q);
          }}
          onSearchSubmit={(q) => {
            openCatalog({ search: q });
          }}
          onGoHome={() => {
            if (route.view === "home") {
              window.scrollTo({ top: 0, behavior: "smooth" });
            } else {
              navigate({ view: "home" });
            }
          }}
          onOpenCatalog={openCatalog}
          onToggleUiTheme={toggleUiTheme}
          onSync={handleSync}
          onOpenShelf={() => setShelfOpen(true)}
        />
      )}

      {route.view === "home" && (
        <LibraryView
          uiTheme={uiTheme}
          health={health}
          library={library}
          onTagsLoaded={setGlobalTags}
          onAccentSeedChange={setAccentSeed}
          onOpenCatalog={openCatalog}
          onOpenNovel={(slug) => navigate({ view: "novel", slug })}
          onReadChapter={(slug, chapterIndex) =>
            navigate({ view: "reader", slug, chapterIndex })
          }
          onToggleBookmark={handleToggleBookmark}
          onOpenShelf={() => setShelfOpen(true)}
        />
      )}

      {route.view === "catalog" && (
        <CatalogView
          uiTheme={uiTheme}
          health={health}
          library={library}
          query={catalogSearch}
          onQueryChange={setCatalogSearch}
          onTagsLoaded={setGlobalTags}
          onOpenCatalog={openCatalog}
          onOpenNovel={(slug) => navigate({ view: "novel", slug })}
          onReadChapter={(slug, chapterIndex) =>
            navigate({ view: "reader", slug, chapterIndex })
          }
          onToggleBookmark={handleToggleBookmark}
          initialTag={route.tag || "all"}
          initialStatus={route.status || "all"}
          initialLang={route.lang || "all"}
          initialSort={route.sort || "updated"}
        />
      )}

      {route.view === "novel" && (
        <NovelDetailView
          uiTheme={uiTheme}
          slug={route.slug}
          library={library}
          onAccentSeedChange={setAccentSeed}
          onBack={() => openCatalog({})}
          onFilterTag={(tag) => openCatalog({ tag })}
          onSearchAuthor={(author) => openCatalog({ search: author })}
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
    </div>
  );
}

export default App;
