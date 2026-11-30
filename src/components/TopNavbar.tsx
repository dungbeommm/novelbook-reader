import {
  Bookmark,
  ChevronDown,
  Moon,
  RefreshCw,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { BucketStatus, LibraryState } from "../types";
import type { CatalogRouteParams } from "../utils/routes";
import { BrandLogo } from "./BrandLogo";

interface TopNavbarProps {
  uiTheme: "dark" | "light";
  activePage: "home" | "catalog" | "novel";
  activeStatus?: string;
  activeTag?: string;
  health: BucketStatus | null;
  library: LibraryState;
  tags: Array<{ name: string; count: number }>;
  syncing: boolean;
  searchValue?: string;
  onSearchChange?: (q: string) => void;
  onSearchSubmit?: (q: string) => void;
  onGoHome: () => void;
  onOpenCatalog: (params?: CatalogRouteParams) => void;
  onToggleUiTheme: () => void;
  onSync: () => void;
  onOpenShelf: () => void;
}

export function TopNavbar({
  uiTheme,
  activePage,
  activeStatus,
  activeTag,
  health,
  library,
  tags,
  syncing,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  onGoHome,
  onOpenCatalog,
  onToggleUiTheme,
  onSync,
  onOpenShelf,
}: TopNavbarProps) {
  const isDark = uiTheme === "dark";
  const [openMenu, setOpenMenu] = useState<"genres" | "ranks" | null>(null);
  const [localSearch, setLocalSearch] = useState(searchValue || "");
  const navMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (searchValue !== undefined) {
      setLocalSearch(searchValue);
    }
  }, [searchValue]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = localSearch.trim();
    if (onSearchSubmit) {
      onSearchSubmit(q);
    } else {
      onOpenCatalog({ search: q });
    }
  };

  const isGenreAllActive =
    activePage === "catalog" &&
    (!activeTag || activeTag === "all") &&
    activeStatus !== "Hoàn Thành";

  const isGenreNavActive =
    openMenu === "genres" ||
    (activePage === "catalog" && activeStatus !== "Hoàn Thành");

  return (
    <header
      ref={navMenuRef}
      className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors duration-300 ${
        isDark
          ? "border-white/8 bg-[#121215]/92"
          : "border-stone-200/75 bg-white/95"
      }`}
    >
      <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        {/* Left: Brand Logo + Concise Nav Links (Thể loại includes Tất cả) */}
        <div className="flex items-center gap-6">
          <button
            onClick={onGoHome}
            className="group flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap"
          >
            <BrandLogo
              isDark={isDark}
              className="h-9 w-9 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="text-[17px] font-bold tracking-tight">
              NovelBook
            </span>
          </button>

          <nav className="hidden items-center gap-1 lg:flex">
            {/* Thể loại 4-column mega dropdown (contains "Tất cả" + genres) */}
            <div className="relative">
              <button
                onClick={() =>
                  setOpenMenu(openMenu === "genres" ? null : "genres")
                }
                aria-expanded={openMenu === "genres"}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors duration-300 whitespace-nowrap ${
                  isGenreNavActive
                    ? "text-[var(--nb-accent-text)]"
                    : isDark
                    ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                    : "text-stone-700 hover:bg-stone-100/80 hover:text-stone-950"
                }`}
              >
                <span>Thể loại</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-70 transition-transform duration-200 ${
                    openMenu === "genres" ? "rotate-180" : ""
                  }`}
                />
              </button>

              {openMenu === "genres" && (
                <div
                  className={`animate-popover-in absolute left-0 top-12 z-50 w-[560px] max-w-[calc(100vw-2rem)] rounded-2xl border p-4 ${
                    isDark
                      ? "border-white/10 bg-[#1A1A1E] shadow-[0_24px_56px_-14px_rgba(0,0,0,0.85)]"
                      : "border-stone-200/80 bg-white shadow-[0_20px_50px_-14px_rgba(28,25,23,0.16)]"
                  }`}
                >
                  <div className="grid max-h-[340px] grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-4">
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenCatalog({ tag: "all" });
                      }}
                      className={`rounded-xl px-3.5 py-2.5 text-left text-[13.5px] transition-colors ${
                        isGenreAllActive
                          ? "bg-[var(--nb-accent-soft)] font-semibold text-[var(--nb-accent-text)]"
                          : isDark
                          ? "font-medium text-zinc-200 hover:bg-white/7 hover:text-white"
                          : "font-medium text-stone-800 hover:bg-stone-100/80 hover:text-stone-950"
                      }`}
                    >
                      Tất cả
                    </button>

                    {tags.slice(0, 23).map((t) => {
                      const isActive =
                        activePage === "catalog" && activeTag === t.name;
                      return (
                        <button
                          key={t.name}
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenCatalog({ tag: t.name });
                          }}
                          title={`${t.name} (${t.count} truyện)`}
                          className={`truncate rounded-xl px-3.5 py-2.5 text-left text-[13.5px] transition-colors ${
                            isActive
                              ? "bg-[var(--nb-accent-soft)] font-semibold text-[var(--nb-accent-text)]"
                              : isDark
                              ? "font-medium text-zinc-200 hover:bg-white/7 hover:text-white"
                              : "font-medium text-stone-800 hover:bg-stone-100/80 hover:text-stone-950"
                          }`}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Bảng xếp hạng dropdown */}
            <div className="relative">
              <button
                onClick={() =>
                  setOpenMenu(openMenu === "ranks" ? null : "ranks")
                }
                aria-expanded={openMenu === "ranks"}
                className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors duration-300 whitespace-nowrap ${
                  openMenu === "ranks"
                    ? "text-[var(--nb-accent-text)]"
                    : isDark
                    ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                    : "text-stone-700 hover:bg-stone-100/80 hover:text-stone-950"
                }`}
              >
                <span>Bảng xếp hạng</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-70 transition-transform duration-200 ${
                    openMenu === "ranks" ? "rotate-180" : ""
                  }`}
                />
              </button>
              {openMenu === "ranks" && (
                <div
                  className={`animate-popover-in absolute left-0 top-12 z-50 w-56 rounded-2xl border p-2 ${
                    isDark
                      ? "border-white/10 bg-[#1A1A1E] shadow-[0_24px_56px_-14px_rgba(0,0,0,0.85)]"
                      : "border-stone-200/80 bg-white shadow-[0_20px_50px_-14px_rgba(28,25,23,0.16)]"
                  }`}
                >
                  {[
                    {
                      label: "Nhiều chương nhất",
                      params: { sort: "chapters" },
                    },
                    {
                      label: "Mới cập nhật",
                      params: { sort: "updated" },
                    },
                    {
                      label: "Truyện đã hoàn thành",
                      params: { status: "Hoàn Thành", sort: "chapters" },
                    },
                    {
                      label: "Kho Raw Trung",
                      params: { lang: "zh", sort: "chapters" },
                    },
                  ].map((item) => (
                    <button
                      key={item.label}
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenCatalog(item.params);
                      }}
                      className={`block w-full rounded-xl px-3.5 py-2 text-left text-[13.5px] font-medium transition-colors ${
                        isDark
                          ? "text-zinc-200 hover:bg-white/7 hover:text-white"
                          : "text-stone-700 hover:bg-stone-100/80 hover:text-stone-950"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() =>
                onOpenCatalog({ status: "Hoàn Thành", sort: "chapters" })
              }
              className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium transition-colors duration-300 whitespace-nowrap ${
                activeStatus === "Hoàn Thành"
                  ? "text-[var(--nb-accent-text)]"
                  : isDark
                  ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                  : "text-stone-700 hover:bg-stone-100/80 hover:text-stone-950"
              }`}
            >
              Truyện Full
            </button>
          </nav>
        </div>

        {/* Right: Search + Theme Toggle + Sync + Shelf CTA */}
        <div className="flex flex-1 items-center justify-end gap-2 sm:gap-2.5">
          <form
            onSubmit={handleSubmit}
            className="relative hidden w-full max-w-[280px] sm:block"
          >
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                isDark ? "text-zinc-500" : "text-stone-400"
              }`}
            />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                onSearchChange?.(e.target.value);
              }}
              placeholder="Tìm truyện, tác giả..."
              aria-label="Tìm truyện, tác giả"
              className={`h-9 w-full rounded-full border pl-9 pr-8 text-[13.5px] transition-colors focus:border-[var(--nb-accent-border)] focus:outline-none ${
                isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-100 placeholder:text-zinc-500"
                  : "border-transparent bg-[#F4F3F1] text-stone-900 placeholder:text-stone-400 focus:bg-white"
              }`}
            />
            {localSearch && (
              <button
                type="button"
                onClick={() => {
                  setLocalSearch("");
                  onSearchChange?.("");
                }}
                aria-label="Xóa từ khóa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          <button
            onClick={onToggleUiTheme}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95 ${
              isDark
                ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:bg-white/10 hover:text-white"
                : "border-stone-200/90 bg-white text-stone-600 hover:bg-stone-100 hover:text-stone-900"
            }`}
            title={
              isDark
                ? "Chuyển sang giao diện Sáng"
                : "Chuyển sang giao diện Tối"
            }
            aria-label={
              isDark
                ? "Chuyển sang giao diện Sáng"
                : "Chuyển sang giao diện Tối"
            }
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            onClick={onSync}
            disabled={syncing || health?.syncing}
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95 disabled:opacity-50 ${
              isDark
                ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:bg-white/10 hover:text-white"
                : "border-stone-200/90 bg-white text-stone-600 hover:bg-stone-100 hover:text-stone-900"
            }`}
            title="Đồng bộ lại danh sách truyện"
            aria-label="Đồng bộ lại danh sách truyện"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                syncing || health?.syncing
                  ? "animate-spin text-[var(--nb-accent-text)]"
                  : ""
              }`}
            />
          </button>

          <button
            onClick={onOpenShelf}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--nb-accent)] px-4 text-[13.5px] font-semibold text-white transition-all duration-300 hover:bg-[var(--nb-accent-hover)] active:scale-95 whitespace-nowrap"
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Tủ truyện</span>
            {(library.bookmarks.length > 0 || library.history.length > 0) && (
              <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] leading-none tabular-nums">
                {library.bookmarks.length || library.history.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
