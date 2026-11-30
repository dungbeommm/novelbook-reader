import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fetchNovels } from "../api";
import type { BucketStatus, LibraryState, NovelsResponse } from "../types";
import { buildRouteUrl, type CatalogRouteParams } from "../utils/routes";
import { NovelCard, NovelListItem } from "./NovelCard";

interface CatalogViewProps {
  uiTheme: "dark" | "light";
  health: BucketStatus | null;
  library: LibraryState;
  query: string;
  onQueryChange: (q: string) => void;
  onTagsLoaded?: (tags: Array<{ name: string; count: number }>) => void;
  onOpenCatalog: (params?: CatalogRouteParams) => void;
  onOpenNovel: (slug: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
  initialTag?: string;
  initialStatus?: string;
  initialLang?: string;
  initialSort?: string;
}

const SORT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "updated", label: "Mới cập nhật" },
  { value: "chapters", label: "Nhiều chương nhất" },
  { value: "title", label: "Tên truyện (A–Z)" },
  { value: "author", label: "Tác giả (A–Z)" },
];

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "Đang Ra", label: "Đang ra" },
  { value: "Hoàn Thành", label: "Hoàn thành" },
];

export function CatalogView({
  uiTheme,
  health,
  library,
  query,
  onQueryChange,
  onTagsLoaded,
  onOpenCatalog,
  onOpenNovel,
  onReadChapter,
  onToggleBookmark,
  initialTag = "all",
  initialStatus = "all",
  initialLang = "all",
  initialSort = "updated",
}: CatalogViewProps) {
  const isDark = uiTheme === "dark";

  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [langFilter, setLangFilter] = useState(initialLang);
  const [onlyWithCover, setOnlyWithCover] = useState(false);
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [sortBy, setSortBy] = useState(initialSort);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);

  const [openFilterMenu, setOpenFilterMenu] = useState<
    "status" | "type" | "sort" | null
  >(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);
  const tagStripRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const [data, setData] = useState<NovelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const updateTagScrollState = () => {
    const el = tagStripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 4);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 4);
  };

  const scrollTagsBy = (direction: -1 | 1) => {
    const el = tagStripRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateTagScrollState);
    const el = tagStripRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && el
        ? new ResizeObserver(updateTagScrollState)
        : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", updateTagScrollState);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", updateTagScrollState);
    };
  }, [data?.facets.tags]);

  useEffect(() => {
    setSelectedTag(initialTag || "all");
    setStatusFilter(initialStatus || "all");
    setLangFilter(initialLang || "all");
    setSortBy(initialSort || "updated");
    setPage(1);
  }, [initialTag, initialStatus, initialLang, initialSort]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const nextUrl = buildRouteUrl({
      view: "catalog",
      search: debouncedQuery,
      tag: selectedTag,
      status: statusFilter,
      lang: langFilter,
      sort: sortBy,
    });
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [debouncedQuery, selectedTag, statusFilter, langFilter, sortBy]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        filterMenuRef.current &&
        !filterMenuRef.current.contains(e.target as Node)
      ) {
        setOpenFilterMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenFilterMenu(null);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchNovels({
      q: debouncedQuery,
      status: statusFilter,
      lang: langFilter,
      hasCover: onlyWithCover ? "true" : "all",
      tag: selectedTag,
      sort: sortBy,
      page,
      limit: 24,
    })
      .then((res) => {
        if (!active) return;
        setData(res);
        if (res.facets?.tags?.length) {
          onTagsLoaded?.(res.facets.tags);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    debouncedQuery,
    statusFilter,
    langFilter,
    onlyWithCover,
    selectedTag,
    sortBy,
    page,
    health?.lastSyncedAt,
  ]);

  const bookmarkSet = new Set(library.bookmarks);
  const historyMap = new Map(library.history.map((h) => [h.slug, h]));

  const hasActiveFilter =
    Boolean(debouncedQuery) ||
    statusFilter !== "all" ||
    langFilter !== "all" ||
    onlyWithCover ||
    selectedTag !== "all" ||
    sortBy !== "updated";

  const resetFilters = () => {
    onQueryChange("");
    setDebouncedQuery("");
    setStatusFilter("all");
    setLangFilter("all");
    setOnlyWithCover(false);
    setSelectedTag("all");
    setSortBy("updated");
    setPage(1);
    setOpenFilterMenu(null);
    onOpenCatalog({});
  };

  const accentBg = isDark
    ? "bg-[#EB5E28] hover:bg-[#D44E1B]"
    : "bg-[#C84316] hover:bg-[#AE3710]";
  const accentText = isDark ? "text-[#FF7D50]" : "text-[#C84316]";

  const currentSortLabel =
    SORT_OPTIONS.find((o) => o.value === sortBy)?.label || "Mới cập nhật";

  const statusButtonLabel =
    statusFilter === "Hoàn Thành"
      ? "Trạng thái: Hoàn thành"
      : statusFilter === "Đang Ra"
      ? "Trạng thái: Đang ra"
      : "Trạng thái";

  const typeButtonLabel =
    langFilter === "vi"
      ? onlyWithCover
        ? "Loại: Tiếng Việt · Có bìa"
        : "Loại: Tiếng Việt"
      : langFilter === "zh"
      ? onlyWithCover
        ? "Loại: Raw Trung · Có bìa"
        : "Loại: Raw Trung"
      : onlyWithCover
      ? "Loại: Có ảnh bìa"
      : "Loại";

  const dropdownBtnBase = (active: boolean) =>
    `inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
      active
        ? isDark
          ? "border-[#EB5E28]/55 bg-[#EB5E28]/14 text-[#FF7D50]"
          : "border-[#C84316]/40 bg-[#FDF2EE] text-[#C84316]"
        : isDark
        ? "border-white/12 bg-[#16161A] text-zinc-200 hover:border-white/25 hover:text-white"
        : "border-stone-200/90 bg-white text-stone-700 hover:border-stone-300 hover:text-stone-950"
    }`;

  const popoverPanelClass = `animate-popover-in absolute left-0 top-11 z-40 min-w-[200px] rounded-2xl border p-1.5 ${
    isDark
      ? "border-white/10 bg-[#1A1A1E] shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)]"
      : "border-stone-200/85 bg-white shadow-[0_18px_42px_-14px_rgba(28,25,23,0.16)]"
  }`;

  const popoverItemClass = (selected: boolean) =>
    `flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[13.5px] transition-colors ${
      selected
        ? isDark
          ? "bg-[#EB5E28]/16 font-semibold text-[#FF7D50]"
          : "bg-[#FDF2EE] font-semibold text-[#C84316]"
        : isDark
        ? "font-medium text-zinc-200 hover:bg-white/7 hover:text-white"
        : "font-medium text-stone-700 hover:bg-stone-100/80 hover:text-stone-950"
    }`;

  return (
    <div
      className={`min-h-[calc(100vh-57px)] transition-colors duration-200 ${
        isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-white text-stone-900"
      }`}
    >
      <main className="animate-page-enter mx-auto max-w-[1160px] px-4 pt-7 pb-14 sm:px-6">
        {/* Clean Editorial Heading matching apptruyenchu.app */}
        <h1 className="text-[26px] font-bold tracking-[-0.02em] sm:text-[28px]">
          Danh sách truyện
        </h1>

        {/* Mobile search input (hidden on sm+ since TopNavbar has search) */}
        <div className="relative mt-4 sm:hidden">
          <Search
            className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
              isDark ? "text-zinc-500" : "text-stone-400"
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Tìm truyện, tác giả..."
            aria-label="Tìm truyện, tác giả"
            className={`h-10 w-full rounded-full border pl-10 pr-9 text-sm transition-colors focus:outline-none ${
              isDark
                ? "border-white/10 bg-[#1B1B1F] text-zinc-100 placeholder:text-zinc-500 focus:border-[#EB5E28]/60"
                : "border-stone-200 bg-[#F4F3F1] text-stone-900 placeholder:text-stone-400 focus:border-[#C84316]/35 focus:bg-white"
            }`}
          />
          {query && (
            <button
              onClick={() => onQueryChange("")}
              aria-label="Xóa từ khóa"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Row 1: Horizontal Genre Strip with Subtle Edge-Fade Scroll Arrows */}
        <div className="relative mt-5 flex items-center">
          <div
            aria-hidden={!canScrollLeft}
            className={`pointer-events-none absolute inset-y-0 left-0 z-10 flex w-12 items-center bg-gradient-to-r to-transparent pb-1 transition-opacity duration-200 ${
              canScrollLeft ? "opacity-100" : "opacity-0"
            } ${
              isDark
                ? "from-[#0F0F11] via-[#0F0F11]/90"
                : "from-white via-white/90"
            }`}
          >
            <button
              type="button"
              onClick={() => scrollTagsBy(-1)}
              tabIndex={canScrollLeft ? 0 : -1}
              aria-label="Cuộn bộ lọc sang trái"
              className={`group inline-flex h-8 w-7 items-center justify-start transition-colors active:scale-90 ${
                canScrollLeft ? "pointer-events-auto" : "pointer-events-none"
              } ${
                isDark
                  ? "text-zinc-500 hover:text-zinc-100"
                  : "text-stone-400 hover:text-stone-900"
              }`}
            >
              <ChevronLeft
                className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5"
                strokeWidth={1.85}
              />
            </button>
          </div>

          <div
            ref={tagStripRef}
            onScroll={updateTagScrollState}
            className="flex w-full items-center gap-2 overflow-x-auto scroll-smooth pb-1 pr-7"
          >
            <button
              onClick={() => {
                setSelectedTag("all");
                setPage(1);
              }}
              aria-pressed={selectedTag === "all"}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                selectedTag === "all"
                  ? isDark
                    ? "border-[#EB5E28] bg-[#EB5E28] text-white"
                    : "border-[#C84316] bg-[#C84316] text-white"
                  : isDark
                  ? "border-white/12 bg-transparent text-zinc-300 hover:border-white/25 hover:text-white"
                  : "border-stone-200/90 bg-white text-stone-700 hover:border-stone-300 hover:text-stone-950"
              }`}
            >
              Tất cả
            </button>

            {(data?.facets.tags || []).map((t) => {
              const isActive = selectedTag === t.name;
              return (
                <button
                  key={t.name}
                  onClick={() => {
                    setSelectedTag(isActive ? "all" : t.name);
                    setPage(1);
                  }}
                  aria-pressed={isActive}
                  title={`${t.name} (${t.count} truyện)`}
                  className={`shrink-0 rounded-full border px-4 py-1.5 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? isDark
                        ? "border-[#EB5E28] bg-[#EB5E28] text-white"
                        : "border-[#C84316] bg-[#C84316] text-white"
                      : isDark
                      ? "border-white/12 bg-transparent text-zinc-300 hover:border-white/25 hover:text-white"
                      : "border-stone-200/90 bg-white text-stone-700 hover:border-stone-300 hover:text-stone-950"
                  }`}
                >
                  {t.name}
                </button>
              );
            })}
          </div>

          <div
            aria-hidden={!canScrollRight}
            className={`pointer-events-none absolute inset-y-0 right-0 z-10 flex w-12 items-center justify-end bg-gradient-to-l to-transparent pb-1 transition-opacity duration-200 ${
              canScrollRight ? "opacity-100" : "opacity-0"
            } ${
              isDark
                ? "from-[#0F0F11] via-[#0F0F11]/90"
                : "from-white via-white/90"
            }`}
          >
            <button
              type="button"
              onClick={() => scrollTagsBy(1)}
              tabIndex={canScrollRight ? 0 : -1}
              aria-label="Cuộn bộ lọc sang phải"
              className={`group inline-flex h-8 w-7 items-center justify-end transition-colors active:scale-90 ${
                canScrollRight ? "pointer-events-auto" : "pointer-events-none"
              } ${
                isDark
                  ? "text-zinc-500 hover:text-zinc-100"
                  : "text-stone-400 hover:text-stone-900"
              }`}
            >
              <ChevronRight
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                strokeWidth={1.85}
              />
            </button>
          </div>
        </div>

        {/* Row 2: Custom Filter Dropdown Pills + "Bỏ lọc" + Subtle View Toggle */}
        <div
          ref={filterMenuRef}
          className="mt-3 flex flex-wrap items-center gap-2.5"
        >
          {/* Trạng thái dropdown */}
          <div className="relative">
            <button
              onClick={() =>
                setOpenFilterMenu(openFilterMenu === "status" ? null : "status")
              }
              aria-expanded={openFilterMenu === "status"}
              className={dropdownBtnBase(
                statusFilter !== "all" || openFilterMenu === "status"
              )}
            >
              <span>{statusButtonLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-65 transition-transform duration-150 ${
                  openFilterMenu === "status" ? "rotate-180" : ""
                }`}
              />
            </button>
            {openFilterMenu === "status" && (
              <div className={popoverPanelClass}>
                {STATUS_OPTIONS.map((opt) => {
                  const selected = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setStatusFilter(opt.value);
                        setPage(1);
                        setOpenFilterMenu(null);
                      }}
                      className={popoverItemClass(selected)}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Loại dropdown (Ngôn ngữ + Ảnh bìa) */}
          <div className="relative">
            <button
              onClick={() =>
                setOpenFilterMenu(openFilterMenu === "type" ? null : "type")
              }
              aria-expanded={openFilterMenu === "type"}
              className={dropdownBtnBase(
                langFilter !== "all" ||
                  onlyWithCover ||
                  openFilterMenu === "type"
              )}
            >
              <span>{typeButtonLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-65 transition-transform duration-150 ${
                  openFilterMenu === "type" ? "rotate-180" : ""
                }`}
              />
            </button>
            {openFilterMenu === "type" && (
              <div className={`${popoverPanelClass} min-w-[220px]`}>
                {[
                  { value: "all", label: "Tất cả ngôn ngữ" },
                  {
                    value: "vi",
                    label: `Tiếng Việt${
                      data?.facets.languages.vi !== undefined
                        ? ` (${data.facets.languages.vi})`
                        : ""
                    }`,
                  },
                  {
                    value: "zh",
                    label: `Raw Trung${
                      data?.facets.languages.zh !== undefined
                        ? ` (${data.facets.languages.zh})`
                        : ""
                    }`,
                  },
                ].map((opt) => {
                  const selected = langFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setLangFilter(opt.value);
                        setPage(1);
                        setOpenFilterMenu(null);
                      }}
                      className={popoverItemClass(selected)}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
                <div
                  className={`my-1.5 border-t ${
                    isDark ? "border-white/8" : "border-stone-100"
                  }`}
                />
                <button
                  onClick={() => {
                    setOnlyWithCover((v) => !v);
                    setPage(1);
                  }}
                  className={popoverItemClass(onlyWithCover)}
                >
                  <span>Chỉ truyện có ảnh bìa</span>
                  {onlyWithCover && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              </div>
            )}
          </div>

          {/* Sắp xếp dropdown */}
          <div className="relative">
            <button
              onClick={() =>
                setOpenFilterMenu(openFilterMenu === "sort" ? null : "sort")
              }
              aria-expanded={openFilterMenu === "sort"}
              className={dropdownBtnBase(
                sortBy !== "updated" || openFilterMenu === "sort"
              )}
            >
              <span>Sắp xếp: {currentSortLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 opacity-65 transition-transform duration-150 ${
                  openFilterMenu === "sort" ? "rotate-180" : ""
                }`}
              />
            </button>
            {openFilterMenu === "sort" && (
              <div className={`${popoverPanelClass} min-w-[210px]`}>
                {SORT_OPTIONS.map((opt) => {
                  const selected = sortBy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setSortBy(opt.value);
                        setPage(1);
                        setOpenFilterMenu(null);
                      }}
                      className={popoverItemClass(selected)}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active search keyword chip */}
          {debouncedQuery && (
            <button
              onClick={() => onQueryChange("")}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${
                isDark
                  ? "border-white/12 bg-white/5 text-zinc-200 hover:bg-white/10"
                  : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              }`}
              title="Xóa từ khóa tìm kiếm"
            >
              <span className="max-w-[180px] truncate">
                "{debouncedQuery}"
              </span>
              <X className="h-3.5 w-3.5 opacity-70" />
            </button>
          )}

          {/* Quiet "Bỏ lọc" button matching apptruyenchu.app */}
          {hasActiveFilter && (
            <button
              onClick={resetFilters}
              className={`px-2 py-1.5 text-[13.5px] font-medium transition-colors ${
                isDark
                  ? "text-zinc-400 hover:text-zinc-100"
                  : "text-stone-500 hover:text-stone-900"
              }`}
            >
              Bỏ lọc
            </button>
          )}

          {/* Subtle right-aligned view mode toggle */}
          <div
            className={`ml-auto hidden items-center rounded-full border p-0.5 sm:inline-flex ${
              isDark
                ? "border-white/10 bg-[#16161A]"
                : "border-stone-200/90 bg-stone-50"
            }`}
          >
            <button
              onClick={() => setViewMode("grid")}
              className={`rounded-full p-1.5 transition-colors ${
                viewMode === "grid"
                  ? isDark
                    ? "bg-[#26262C] text-[#FF7D50]"
                    : "bg-white text-[#C84316] shadow-2xs"
                  : "opacity-50 hover:opacity-100"
              }`}
              title="Dạng lưới"
              aria-label="Dạng lưới"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={`rounded-full p-1.5 transition-colors ${
                viewMode === "list"
                  ? isDark
                    ? "bg-[#26262C] text-[#FF7D50]"
                    : "bg-white text-[#C84316] shadow-2xs"
                  : "opacity-50 hover:opacity-100"
              }`}
              title="Dạng danh sách"
              aria-label="Dạng danh sách"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Row 3: Quiet unboxed result count matching apptruyenchu.app */}
        <p
          className={`mt-5 text-[13.5px] tabular-nums ${
            isDark ? "text-zinc-400" : "text-stone-500"
          }`}
        >
          {data
            ? `${data.pagination.total.toLocaleString("vi-VN")} truyện`
            : "Đang tải danh sách truyện..."}
        </p>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
            Lỗi tải dữ liệu: {error}
          </div>
        )}

        {/* Row 4: Clean 6-column Novel Grid (or List view) */}
        <div className="mt-4">
          {loading && !data ? (
            <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="animate-pulse space-y-2.5">
                  <div
                    className={`aspect-[2/3] w-full rounded-xl ${
                      isDark ? "bg-white/8" : "bg-stone-100"
                    }`}
                  />
                  <div
                    className={`h-3.5 w-4/5 rounded ${
                      isDark ? "bg-white/8" : "bg-stone-100"
                    }`}
                  />
                  <div
                    className={`h-3 w-1/2 rounded ${
                      isDark ? "bg-white/5" : "bg-stone-100/80"
                    }`}
                  />
                </div>
              ))}
            </div>
          ) : data && data.items.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed p-12 text-center ${
                isDark
                  ? "border-white/15 bg-[#16161A]"
                  : "border-stone-200 bg-[#FBFBF9]"
              }`}
            >
              <p className="text-base font-bold">
                Không tìm thấy truyện phù hợp
              </p>
              <p
                className={`mt-1 text-sm ${
                  isDark ? "text-zinc-400" : "text-stone-500"
                }`}
              >
                Thử đổi từ khóa tìm kiếm hoặc bỏ bớt bộ lọc.
              </p>
              {hasActiveFilter && (
                <button
                  onClick={resetFilters}
                  className={`mt-4 rounded-full px-5 py-2 text-xs font-semibold text-white transition active:scale-95 ${accentBg}`}
                >
                  Bỏ lọc
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div
              key={`grid-${page}-${selectedTag}-${sortBy}-${statusFilter}-${langFilter}-${onlyWithCover}-${debouncedQuery}`}
              className="animate-fade-in grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
            >
              {data?.items.map((novel) => (
                <NovelCard
                  key={novel.slug}
                  novel={novel}
                  isDark={isDark}
                  bookmarked={bookmarkSet.has(novel.slug)}
                  readingChapter={historyMap.get(novel.slug)?.chapterIndex}
                  onOpen={() => onOpenNovel(novel.slug)}
                  onToggleBookmark={() => onToggleBookmark(novel.slug)}
                />
              ))}
            </div>
          ) : (
            <div
              key={`list-${page}-${selectedTag}-${sortBy}-${statusFilter}-${langFilter}-${onlyWithCover}-${debouncedQuery}`}
              className="animate-fade-in grid grid-cols-1 gap-3.5 md:grid-cols-2"
            >
              {data?.items.map((novel) => (
                <NovelListItem
                  key={novel.slug}
                  novel={novel}
                  isDark={isDark}
                  bookmarked={bookmarkSet.has(novel.slug)}
                  readingChapter={historyMap.get(novel.slug)?.chapterIndex}
                  onOpen={() => onOpenNovel(novel.slug)}
                  onRead={() =>
                    onReadChapter(
                      novel.slug,
                      historyMap.get(novel.slug)?.chapterIndex ?? 1
                    )
                  }
                  onToggleBookmark={() => onToggleBookmark(novel.slug)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Row 5: Minimalist Pagination matching apptruyenchu.app */}
        {data && data.pagination.totalPages > 1 && (
          <PaginationBar
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            isDark={isDark}
            onChange={(nextPage) => {
              setPage(nextPage);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        )}
      </main>

      <footer
        className={`mt-8 border-t py-6 text-center text-xs ${
          isDark
            ? "border-white/8 bg-[#121215] text-zinc-400"
            : "border-stone-200/75 bg-[#FBFBF9] text-stone-500"
        }`}
      >
        <p
          className={`font-semibold ${
            isDark ? "text-zinc-200" : "text-stone-700"
          }`}
        >
          NovelBook — Đọc truyện trực tuyến
        </p>
        {health && (
          <p className="mt-1.5 inline-flex flex-wrap items-center justify-center gap-1.5 tabular-nums">
            <span>
              {health.novelCount} truyện · {health.withCoverCount} ảnh bìa ·{" "}
              {health.totalChapters.toLocaleString("vi-VN")} chương
            </span>
          </p>
        )}
      </footer>
    </div>
  );
}

function PaginationBar({
  page,
  totalPages,
  isDark,
  onChange,
}: {
  page: number;
  totalPages: number;
  isDark: boolean;
  onChange: (p: number) => void;
}) {
  const pages: Array<number | "..."> = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== "...") {
      pages.push("...");
    }
  }

  return (
    <nav
      aria-label="Phân trang"
      className="flex flex-wrap items-center justify-center gap-1.5 pt-10 pb-2"
    >
      <button
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
        aria-label="Trang trước"
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition active:scale-95 disabled:opacity-35 ${
          isDark
            ? "border-white/10 bg-[#16161A] text-zinc-200 hover:bg-white/8"
            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
        }`}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      {pages.map((p, idx) =>
        p === "..." ? (
          <span
            key={`dots-${idx}`}
            className="px-2 text-sm opacity-45 select-none"
          >
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onChange(p)}
            aria-current={p === page ? "page" : undefined}
            className={`inline-flex h-9 min-w-9 items-center justify-center rounded-full px-3 text-[13.5px] font-semibold tabular-nums transition active:scale-95 ${
              p === page
                ? isDark
                  ? "bg-[#EB5E28] text-white"
                  : "bg-[#C84316] text-white"
                : isDark
                ? "text-zinc-300 hover:bg-white/8 hover:text-white"
                : "text-stone-700 hover:bg-stone-100 hover:text-stone-950"
            }`}
          >
            {p}
          </button>
        )
      )}

      <button
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        aria-label="Trang sau"
        className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition active:scale-95 disabled:opacity-35 ${
          isDark
            ? "border-white/10 bg-[#16161A] text-zinc-200 hover:bg-white/8"
            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
        }`}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}
