import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Moon,
  RefreshCw,
  Search,
  Shuffle,
  Sun,
  Trophy,
  User,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { fetchNovels, getCoverUrl } from "../api";
import type {
  BucketStatus,
  LibraryState,
  NovelsResponse,
  NovelSummary,
} from "../types";
import { BookCover } from "./BookCover";

interface LibraryViewProps {
  uiTheme: "dark" | "light";
  onToggleUiTheme: () => void;
  health: BucketStatus | null;
  library: LibraryState;
  syncing: boolean;
  onSync: () => void;
  onOpenNovel: (slug: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
  onOpenShelf: () => void;
  initialSearch?: string;
  initialTag?: string;
}

export function LibraryView({
  uiTheme,
  onToggleUiTheme,
  health,
  library,
  syncing,
  onSync,
  onOpenNovel,
  onReadChapter,
  onToggleBookmark,
  onOpenShelf,
  initialSearch = "",
  initialTag = "all",
}: LibraryViewProps) {
  const isDark = uiTheme === "dark";

  const [query, setQuery] = useState(initialSearch);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearch);
  const [statusFilter, setStatusFilter] = useState("all");
  const [langFilter, setLangFilter] = useState("all");
  const [onlyWithCover, setOnlyWithCover] = useState(false);
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [sortBy, setSortBy] = useState("updated");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [openMenu, setOpenMenu] = useState<"genres" | "ranks" | null>(null);

  const [data, setData] = useState<NovelsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const navMenuRef = useRef<HTMLDivElement>(null);
  const catalogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (navMenuRef.current && !navMenuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    setQuery(initialSearch);
    setDebouncedQuery(initialSearch);
    setPage(1);
  }, [initialSearch]);

  useEffect(() => {
    setSelectedTag(initialTag || "all");
    setPage(1);
  }, [initialTag]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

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

  const featured = data?.featured || [];
  const rankings = data?.rankings || [];

  useEffect(() => {
    if (featured.length <= 1) return;
    const t = window.setInterval(() => {
      setSpotlightIdx((i) => (i + 1) % featured.length);
    }, 8000);
    return () => window.clearInterval(t);
  }, [featured.length]);

  const bookmarkSet = new Set(library.bookmarks);
  const historyMap = new Map(library.history.map((h) => [h.slug, h]));
  const recentHistory = library.history.slice(0, 3);

  const resetFilters = () => {
    setQuery("");
    setDebouncedQuery("");
    setStatusFilter("all");
    setLangFilter("all");
    setOnlyWithCover(false);
    setSelectedTag("all");
    setSortBy("updated");
    setPage(1);
    setOpenMenu(null);
  };

  const scrollToCatalog = () => {
    catalogRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleOpenRandom = () => {
    const pool = data?.items || [];
    if (pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      onOpenNovel(pick.slug);
    }
  };

  const hasActiveFilter =
    Boolean(debouncedQuery) ||
    statusFilter !== "all" ||
    langFilter !== "all" ||
    onlyWithCover ||
    selectedTag !== "all" ||
    sortBy !== "updated";

  const showShowcase = !hasActiveFilter && page === 1;
  const activeCount = featured.length || 1;
  const safeIdx = spotlightIdx % activeCount;
  const activeSpotlight = featured[safeIdx];

  // Build fanned 5-card slots relative to safeIdx
  const fanSlots =
    featured.length > 0
      ? [
          { offset: -1, posClass: "-translate-x-16 sm:-translate-x-20 -rotate-6 scale-[0.86] z-10 opacity-65" },
          { offset: 3, posClass: "translate-x-28 sm:translate-x-36 rotate-8 scale-[0.74] z-0 opacity-35 hidden sm:block" },
          { offset: 2, posClass: "translate-x-20 sm:translate-x-24 rotate-5 scale-[0.84] z-10 opacity-55" },
          { offset: 1, posClass: "translate-x-10 sm:translate-x-12 rotate-3 scale-[0.92] z-20 opacity-85" },
          { offset: 0, posClass: "translate-x-0 rotate-0 scale-100 z-30 opacity-100" },
        ]
      : [];

  return (
    <div
      className={`min-h-screen transition-colors duration-200 ${
        isDark
          ? "bg-[#0F0F11] text-zinc-100"
          : "bg-[#F8FAFC] text-slate-900"
      }`}
    >
      {/* Top Navbar */}
      <header
        ref={navMenuRef}
        className={`sticky top-0 z-40 border-b backdrop-blur-md ${
          isDark
            ? "border-white/8 bg-[#121215]/92"
            : "border-slate-200/80 bg-white/92"
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Left: Brand + Nav Dropdowns */}
          <div className="flex items-center gap-5">
            <button
              onClick={resetFilters}
              className="flex items-center gap-2.5 text-left group shrink-0"
            >
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-xl text-white shadow-md transition group-hover:scale-105 ${
                  isDark
                    ? "bg-gradient-to-br from-[#F06436] to-[#D94E24] shadow-orange-600/20"
                    : "bg-gradient-to-br from-[#2563EB] to-[#4F46E5] shadow-blue-600/20"
                }`}
              >
                <BookOpen className="h-4.5 w-4.5" />
              </div>
              <div className="leading-tight">
                <span className="text-base font-extrabold tracking-tight sm:text-lg">
                  NovelBook
                </span>
                {health && (
                  <span
                    className={`hidden text-[10px] font-medium md:block ${
                      isDark ? "text-zinc-400" : "text-slate-500"
                    }`}
                  >
                    {health.novelCount} truyện ·{" "}
                    {health.totalChapters.toLocaleString("vi-VN")} ch
                  </span>
                )}
              </div>
            </button>

            <nav className="hidden items-center gap-1 lg:flex">
              {/* Thể loại dropdown */}
              <div className="relative">
                <button
                  onClick={() =>
                    setOpenMenu(openMenu === "genres" ? null : "genres")
                  }
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isDark
                      ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span>Thể loại</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </button>
                {openMenu === "genres" && data && (
                  <div
                    className={`absolute left-0 top-11 z-50 w-80 rounded-2xl border p-3 shadow-2xl ${
                      isDark
                        ? "border-white/10 bg-[#1A1A1E]"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <p
                      className={`mb-2 px-1 text-[11px] font-bold uppercase tracking-wider ${
                        isDark ? "text-zinc-400" : "text-slate-400"
                      }`}
                    >
                      Chọn thể loại phổ biến
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 max-h-72 overflow-y-auto">
                      {data.facets.tags.slice(0, 18).map((t) => (
                        <button
                          key={t.name}
                          onClick={() => {
                            setSelectedTag(t.name);
                            setPage(1);
                            setOpenMenu(null);
                          }}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                            selectedTag === t.name
                              ? isDark
                                ? "bg-[#F06436] text-white"
                                : "bg-[#2563EB] text-white"
                              : isDark
                              ? "text-zinc-300 hover:bg-white/8"
                              : "text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <span className="truncate">{t.name}</span>
                          <span className="ml-1 text-[10px] opacity-65">
                            {t.count}
                          </span>
                        </button>
                      ))}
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
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    isDark
                      ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span>Bảng xếp hạng</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                </button>
                {openMenu === "ranks" && (
                  <div
                    className={`absolute left-0 top-11 z-50 w-56 rounded-2xl border p-2 shadow-2xl ${
                      isDark
                        ? "border-white/10 bg-[#1A1A1E]"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    {[
                      {
                        label: "Nhiều chương nhất",
                        action: () => {
                          setSortBy("chapters");
                          setStatusFilter("all");
                        },
                      },
                      {
                        label: "Mới cập nhật",
                        action: () => {
                          setSortBy("updated");
                          setStatusFilter("all");
                        },
                      },
                      {
                        label: "Truyện đã hoàn thành",
                        action: () => {
                          setStatusFilter("Hoàn Thành");
                          setSortBy("chapters");
                        },
                      },
                      {
                        label: "Kho Raw Trung",
                        action: () => {
                          setLangFilter("zh");
                          setSortBy("chapters");
                        },
                      },
                    ].map((item) => (
                      <button
                        key={item.label}
                        onClick={() => {
                          item.action();
                          setPage(1);
                          setOpenMenu(null);
                        }}
                        className={`block w-full rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                          isDark
                            ? "text-zinc-200 hover:bg-white/8"
                            : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => {
                  setStatusFilter(
                    statusFilter === "Hoàn Thành" ? "all" : "Hoàn Thành"
                  );
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  statusFilter === "Hoàn Thành"
                    ? isDark
                      ? "text-[#FF7D54]"
                      : "text-[#2563EB]"
                    : isDark
                    ? "text-zinc-300 hover:bg-white/6 hover:text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                Truyện Full
              </button>
            </nav>
          </div>

          {/* Right: Pill Search + Theme Toggle + Sync + Tủ truyện */}
          <div className="flex flex-1 items-center justify-end gap-2 sm:gap-2.5">
            <div className="relative w-full max-w-[260px] hidden sm:block">
              <Search
                className={`pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                  isDark ? "text-zinc-500" : "text-slate-400"
                }`}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm truyện, tác giả..."
                className={`w-full rounded-full border py-2 pl-9 pr-8 text-xs focus:outline-none transition ${
                  isDark
                    ? "border-white/10 bg-[#1B1B1F] text-zinc-100 placeholder:text-zinc-500 focus:border-[#F06436]"
                    : "border-slate-200 bg-slate-100/80 text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white"
                }`}
              />
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={onToggleUiTheme}
              className={`rounded-full border p-2 transition ${
                isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:bg-white/10 hover:text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
              title={isDark ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              onClick={onSync}
              disabled={syncing || health?.syncing}
              className={`rounded-full border p-2 transition disabled:opacity-50 ${
                isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:bg-white/10 hover:text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
              title="Đồng bộ mới từ Hugging Face Bucket"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  syncing || health?.syncing
                    ? isDark
                      ? "animate-spin text-[#F06436]"
                      : "animate-spin text-[#2563EB]"
                    : ""
                }`}
              />
            </button>

            <button
              onClick={onOpenShelf}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                isDark
                  ? "bg-[#F06436] hover:bg-[#DC5528] shadow-orange-600/20"
                  : "bg-[#2563EB] hover:bg-[#1D4ED8] shadow-blue-600/20"
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>Tủ truyện</span>
              {(library.bookmarks.length > 0 || library.history.length > 0) && (
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] leading-none">
                  {library.bookmarks.length || library.history.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-7">
        {/* Syncing banner on empty cold start */}
        {health?.syncing && health.novelCount === 0 && (
          <div
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${
              isDark
                ? "border-[#F06436]/30 bg-[#F06436]/10 text-orange-200"
                : "border-blue-200 bg-blue-50 text-blue-900"
            }`}
          >
            <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
            <span>
              Backend đang đồng bộ dữ liệu trực tiếp từ Hugging Face Bucket{" "}
              <code className="font-mono-code text-xs">{health.bucketId}</code>
              ...
            </span>
          </div>
        )}

        {/* HERO SPOTLIGHT ("BTV ĐỀ CỬ" + 3D Fanned Book Covers) */}
        {showShowcase && activeSpotlight && (
          <section
            className={`relative overflow-hidden rounded-3xl border shadow-2xl ${
              isDark
                ? "border-white/8 bg-gradient-to-br from-[#1B1716] via-[#171619] to-[#121215]"
                : "border-slate-800/80 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 text-white"
            }`}
          >
            {/* Subtle blurred glow from active cover */}
            {activeSpotlight.hasCover && (
              <img
                src={getCoverUrl(activeSpotlight.slug)}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 h-full w-2/3 scale-125 object-cover opacity-20 blur-3xl transition-opacity duration-700"
              />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#131214] via-[#151417]/85 to-transparent" />

            {/* Giant Watermark Number ("01", "02"...) */}
            <div className="pointer-events-none absolute right-6 -top-4 select-none text-[130px] font-black leading-none tracking-tighter text-white/[0.04] sm:text-[170px]">
              {String(safeIdx + 1).padStart(2, "0")}
            </div>

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 p-6 sm:p-9 lg:grid-cols-12">
              {/* Left Info Block */}
              <div className="lg:col-span-6 space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#F06436]/30 bg-[#F06436]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#FF855E]">
                  <Flame className="h-3 w-3 fill-current" />
                  <span>BTV Đề Cử · {activeSpotlight.status}</span>
                </div>

                <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl line-clamp-2">
                  {activeSpotlight.title}
                </h2>

                {/* Author + Genre pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setQuery(activeSpotlight.author)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/8 pr-3 pl-1 py-1 text-xs font-medium text-zinc-200 hover:bg-white/14"
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[10px] font-bold text-white">
                      {(activeSpotlight.author || "T").charAt(0).toUpperCase()}
                    </span>
                    <span>{activeSpotlight.author}</span>
                  </button>
                  {activeSpotlight.tags.slice(0, 3).map((tag) => (
                    <button
                      key={tag}
                      onClick={() => {
                        setSelectedTag(tag);
                        setPage(1);
                      }}
                      className="rounded-full bg-white/8 px-3 py-1 text-xs font-medium text-zinc-300 transition hover:bg-white/15 hover:text-white"
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <p className="text-sm leading-relaxed text-zinc-400 line-clamp-3">
                  {activeSpotlight.description}
                </p>

                <p className="text-xs font-medium text-zinc-400">
                  <span className="font-semibold text-zinc-200">
                    {activeSpotlight.chapterCount.toLocaleString("vi-VN")} chương
                  </span>
                  {" · "}
                  <span>
                    {activeSpotlight.language === "zh"
                      ? "Raw Trung"
                      : "Tiếng Việt"}
                  </span>
                  {" · "}
                  <span>{activeSpotlight.status}</span>
                </p>

                {/* Rounded Pill CTA Buttons */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    onClick={() => onReadChapter(activeSpotlight.slug, 1)}
                    className={`rounded-full px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110 ${
                      isDark
                        ? "bg-[#F06436] shadow-orange-600/25"
                        : "bg-[#2563EB] shadow-blue-600/25"
                    }`}
                  >
                    Đọc ngay
                  </button>
                  <button
                    onClick={() => onToggleBookmark(activeSpotlight.slug)}
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/6 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-white/12"
                  >
                    <Bookmark
                      className={`h-4 w-4 ${
                        bookmarkSet.has(activeSpotlight.slug)
                          ? "fill-current text-[#F06436]"
                          : ""
                      }`}
                    />
                    <span>
                      {bookmarkSet.has(activeSpotlight.slug)
                        ? "Đã lưu vào tủ"
                        : "Thêm vào tủ"}
                    </span>
                  </button>
                </div>

                {/* Bottom Indicator Bars + Arrows */}
                {featured.length > 1 && (
                  <div className="flex items-center justify-between pt-3">
                    <div className="flex items-center gap-1.5">
                      {featured.map((item, idx) => (
                        <button
                          key={item.slug}
                          onClick={() => setSpotlightIdx(idx)}
                          aria-label={`Xem truyện đề cử ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === safeIdx
                              ? isDark
                                ? "w-7 bg-[#F06436]"
                                : "w-7 bg-[#2563EB]"
                              : "w-4 bg-white/20 hover:bg-white/40"
                          }`}
                        />
                      ))}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() =>
                          setSpotlightIdx(
                            (safeIdx - 1 + featured.length) % featured.length
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-white"
                        aria-label="Slide trước"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() =>
                          setSpotlightIdx((safeIdx + 1) % featured.length)
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/5 text-zinc-300 transition hover:bg-white/15 hover:text-white"
                        aria-label="Slide tiếp theo"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right 3D Fanned Cover Deck */}
              <div className="relative flex h-[280px] items-center justify-center sm:h-[320px] lg:col-span-6">
                {fanSlots.map(({ offset, posClass }) => {
                  const targetIdx =
                    (safeIdx + offset + featured.length) % featured.length;
                  const item = featured[targetIdx];
                  if (!item) return null;
                  const isFront = offset === 0;
                  return (
                    <button
                      key={`${offset}-${item.slug}`}
                      onClick={() =>
                        isFront
                          ? onOpenNovel(item.slug)
                          : setSpotlightIdx(targetIdx)
                      }
                      className={`absolute w-40 transition-all duration-500 ease-out sm:w-48 ${posClass} ${
                        isFront ? "hover:scale-[1.03]" : "hover:opacity-95"
                      }`}
                      title={
                        isFront
                          ? `Mở ${item.title}`
                          : `Chuyển tới ${item.title}`
                      }
                    >
                      <BookCover
                        novel={item}
                        size="lg"
                        className={`rounded-2xl ${
                          isFront
                            ? "shadow-[0_24px_48px_-12px_rgba(0,0,0,0.85)] ring-1 ring-white/20"
                            : "shadow-xl ring-1 ring-white/10"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* "Đang đọc dở" Bar (Always clean like screenshot) */}
        {showShowcase && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Đang đọc dở</h2>
              {recentHistory.length > 0 && (
                <button
                  onClick={onOpenShelf}
                  className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                    isDark ? "text-[#FF7D54]" : "text-[#2563EB]"
                  }`}
                >
                  Xem tủ truyện
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {recentHistory.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {recentHistory.map((item) => {
                  const progressPct =
                    item.novel.chapterCount > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (item.chapterIndex / item.novel.chapterCount) * 100
                          )
                        )
                      : 0;
                  return (
                    <div
                      key={item.slug}
                      className={`flex items-center gap-3.5 rounded-2xl border p-3 transition ${
                        isDark
                          ? "border-white/8 bg-[#17171A] hover:border-white/15"
                          : "border-slate-200 bg-white hover:border-blue-200 shadow-2xs"
                      }`}
                    >
                      <button
                        onClick={() => onOpenNovel(item.slug)}
                        className="w-12 shrink-0"
                      >
                        <BookCover novel={item.novel} size="sm" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => onOpenNovel(item.slug)}
                          className={`text-left text-sm font-bold line-clamp-1 ${
                            isDark
                              ? "text-zinc-100 hover:text-[#FF7D54]"
                              : "text-slate-900 hover:text-[#2563EB]"
                          }`}
                        >
                          {item.novel.title}
                        </button>
                        <p
                          className={`mt-0.5 text-xs line-clamp-1 ${
                            isDark ? "text-zinc-400" : "text-slate-500"
                          }`}
                        >
                          {item.chapterTitle}
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <div
                            className={`h-1.5 flex-1 overflow-hidden rounded-full ${
                              isDark ? "bg-white/10" : "bg-slate-200"
                            }`}
                          >
                            <div
                              className={`h-full rounded-full ${
                                isDark ? "bg-[#F06436]" : "bg-[#2563EB]"
                              }`}
                              style={{ width: `${Math.max(4, progressPct)}%` }}
                            />
                          </div>
                          <button
                            onClick={() =>
                              onReadChapter(item.slug, item.chapterIndex)
                            }
                            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold text-white ${
                              isDark
                                ? "bg-[#F06436] hover:bg-[#DC5528]"
                                : "bg-[#2563EB] hover:bg-[#1D4ED8]"
                            }`}
                          >
                            Đọc tiếp
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 ${
                  isDark
                    ? "border-white/8 bg-[#17171A]"
                    : "border-slate-200 bg-white shadow-2xs"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      isDark
                        ? "bg-[#F06436]/15 text-[#FF7D54]"
                        : "bg-blue-50 text-[#2563EB]"
                    }`}
                  >
                    <BookOpen className="h-4.5 w-4.5" />
                  </div>
                  <p
                    className={`text-sm ${
                      isDark ? "text-zinc-300" : "text-slate-600"
                    }`}
                  >
                    Chọn truyện bất kỳ để bắt đầu đọc — lịch sử và vị trí đọc sẽ
                    tự động được lưu lại
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleOpenRandom}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white transition ${
                      isDark
                        ? "bg-[#F06436] hover:bg-[#DC5528]"
                        : "bg-[#2563EB] hover:bg-[#1D4ED8]"
                    }`}
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Đọc ngẫu nhiên
                  </button>
                  <button
                    onClick={onOpenShelf}
                    className={`rounded-full border px-4 py-2 text-xs font-semibold transition ${
                      isDark
                        ? "border-white/12 bg-white/5 text-zinc-200 hover:bg-white/10"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Tủ truyện
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TWO-COLUMN SHOWCASE: "Mới cập nhật" (left) + "Bảng xếp hạng" (right) */}
        {showShowcase && data && data.items.length > 0 && (
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 8 cols: Mới cập nhật */}
            <div className="lg:col-span-8 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight">
                  Mới cập nhật
                </h2>
                <button
                  onClick={scrollToCatalog}
                  className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                    isDark ? "text-[#FF7D54]" : "text-[#2563EB]"
                  }`}
                >
                  Xem tất cả
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {data.items.slice(0, 8).map((novel) => (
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
            </div>

            {/* Right 4 cols: Bảng xếp hạng */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy
                    className={`h-4.5 w-4.5 ${
                      isDark ? "text-[#FF7D54]" : "text-amber-500"
                    }`}
                  />
                  <h2 className="text-lg font-bold tracking-tight">
                    Bảng xếp hạng
                  </h2>
                </div>
                <button
                  onClick={() => {
                    setSortBy("chapters");
                    setPage(1);
                    scrollToCatalog();
                  }}
                  className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${
                    isDark ? "text-[#FF7D54]" : "text-[#2563EB]"
                  }`}
                >
                  Xem tất cả
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div
                className={`rounded-2xl border divide-y ${
                  isDark
                    ? "border-white/8 bg-[#17171A] divide-white/6"
                    : "border-slate-200 bg-white divide-slate-100 shadow-2xs"
                }`}
              >
                {rankings.slice(0, 9).map((novel, idx) => {
                  const rankNum = String(idx + 1).padStart(2, "0");
                  const rankColor =
                    idx === 0
                      ? "text-[#F06436]"
                      : idx === 1
                      ? "text-amber-400"
                      : idx === 2
                      ? "text-emerald-400"
                      : isDark
                      ? "text-zinc-500"
                      : "text-slate-400";
                  return (
                    <button
                      key={novel.slug}
                      onClick={() => onOpenNovel(novel.slug)}
                      className={`group flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition ${
                        isDark ? "hover:bg-white/4" : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`w-6 shrink-0 font-mono-code text-sm font-extrabold ${rankColor}`}
                      >
                        {rankNum}
                      </span>
                      <div className="w-10 shrink-0">
                        <BookCover novel={novel} size="sm" className="rounded-md" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`truncate text-xs font-bold transition ${
                            isDark
                              ? "text-zinc-100 group-hover:text-[#FF7D54]"
                              : "text-slate-900 group-hover:text-[#2563EB]"
                          }`}
                        >
                          {novel.title}
                        </p>
                        <p
                          className={`mt-0.5 truncate text-[11px] ${
                            isDark ? "text-zinc-400" : "text-slate-500"
                          }`}
                        >
                          {novel.author} ·{" "}
                          {novel.chapterCount.toLocaleString("vi-VN")} ch
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* FULL FILTERABLE CATALOG SECTION */}
        <section ref={catalogRef} className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`h-5 w-1 rounded-full ${
                  isDark ? "bg-[#F06436]" : "bg-[#2563EB]"
                }`}
              />
              <h2 className="text-lg font-bold tracking-tight">
                {hasActiveFilter ? "Kết quả lọc kho truyện" : "Toàn bộ kho truyện"}
              </h2>
              {data && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isDark
                      ? "bg-white/8 text-zinc-300"
                      : "bg-slate-200/70 text-slate-600"
                  }`}
                >
                  {data.pagination.total}
                </span>
              )}
            </div>

            {hasActiveFilter && (
              <button
                onClick={resetFilters}
                className={`text-xs font-semibold hover:underline ${
                  isDark ? "text-[#FF7D54]" : "text-[#2563EB]"
                }`}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>

          {/* Filter & Search Toolbar */}
          <div
            className={`rounded-2xl border p-4 space-y-3.5 ${
              isDark
                ? "border-white/8 bg-[#17171A]"
                : "border-slate-200 bg-white shadow-2xs"
            }`}
          >
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search
                  className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                    isDark ? "text-zinc-500" : "text-slate-400"
                  }`}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm tên truyện, tác giả (hỗ trợ gõ không dấu)..."
                  className={`w-full rounded-xl border py-2.5 pl-10 pr-9 text-sm focus:outline-none ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-100 placeholder:text-zinc-500 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white"
                  }`}
                />
                {query && (
                  <button
                    onClick={() => setQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 opacity-60 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-200 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-700 focus:border-[#2563EB]"
                  }`}
                >
                  <option value="all">Trạng thái: Tất cả</option>
                  <option value="Hoàn Thành">Hoàn Thành</option>
                  <option value="Đang Ra">Đang Ra</option>
                </select>

                <select
                  value={langFilter}
                  onChange={(e) => {
                    setLangFilter(e.target.value);
                    setPage(1);
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-200 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-700 focus:border-[#2563EB]"
                  }`}
                >
                  <option value="all">Ngôn ngữ: Tất cả</option>
                  <option value="vi">
                    Tiếng Việt ({data?.facets.languages.vi ?? "..."})
                  </option>
                  <option value="zh">
                    Raw Trung ({data?.facets.languages.zh ?? "..."})
                  </option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value);
                    setPage(1);
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold focus:outline-none ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-200 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-700 focus:border-[#2563EB]"
                  }`}
                >
                  <option value="updated">Mới cập nhật</option>
                  <option value="chapters">Nhiều chương nhất</option>
                  <option value="title">Tên truyện (A–Z)</option>
                  <option value="author">Tác giả (A–Z)</option>
                </select>

                <button
                  onClick={() => {
                    setOnlyWithCover((v) => !v);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    onlyWithCover
                      ? isDark
                        ? "border-[#F06436] bg-[#F06436]/15 text-[#FF7D54]"
                        : "border-blue-300 bg-blue-50 text-[#2563EB]"
                      : isDark
                      ? "border-white/10 bg-[#101012] text-zinc-300 hover:text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  Có bìa
                </button>

                <div
                  className={`inline-flex rounded-xl border p-0.5 ${
                    isDark
                      ? "border-white/10 bg-[#101012]"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <button
                    onClick={() => setViewMode("grid")}
                    className={`rounded-lg p-1.5 transition ${
                      viewMode === "grid"
                        ? isDark
                          ? "bg-[#242429] text-[#FF7D54]"
                          : "bg-white text-[#2563EB] shadow-2xs"
                        : "opacity-55 hover:opacity-100"
                    }`}
                    title="Dạng lưới"
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setViewMode("list")}
                    className={`rounded-lg p-1.5 transition ${
                      viewMode === "list"
                        ? isDark
                          ? "bg-[#242429] text-[#FF7D54]"
                          : "bg-white text-[#2563EB] shadow-2xs"
                        : "opacity-55 hover:opacity-100"
                    }`}
                    title="Dạng danh sách"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Tag Pills */}
            {data && data.facets.tags.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  onClick={() => {
                    setSelectedTag("all");
                    setPage(1);
                  }}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedTag === "all"
                      ? isDark
                        ? "bg-[#F06436] text-white"
                        : "bg-[#2563EB] text-white"
                      : isDark
                      ? "bg-white/6 text-zinc-400 hover:bg-white/12 hover:text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Tất cả thể loại
                </button>
                {data.facets.tags.slice(0, 16).map((t) => (
                  <button
                    key={t.name}
                    onClick={() => {
                      setSelectedTag(selectedTag === t.name ? "all" : t.name);
                      setPage(1);
                    }}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                      selectedTag === t.name
                        ? isDark
                          ? "bg-[#F06436] text-white"
                          : "bg-[#2563EB] text-white"
                        : isDark
                        ? "bg-white/6 text-zinc-400 hover:bg-white/12 hover:text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    #{t.name} ({t.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
              Lỗi tải dữ liệu: {error}
            </div>
          )}

          {loading && !data ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="animate-pulse space-y-2">
                  <div
                    className={`aspect-[2/3] w-full rounded-xl ${
                      isDark ? "bg-white/8" : "bg-slate-200"
                    }`}
                  />
                  <div
                    className={`h-3.5 w-4/5 rounded ${
                      isDark ? "bg-white/8" : "bg-slate-200"
                    }`}
                  />
                  <div
                    className={`h-3 w-1/2 rounded ${
                      isDark ? "bg-white/5" : "bg-slate-100"
                    }`}
                  />
                </div>
              ))}
            </div>
          ) : data && data.items.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed p-12 text-center ${
                isDark
                  ? "border-white/15 bg-[#17171A]"
                  : "border-slate-300 bg-white"
              }`}
            >
              <p className="text-base font-bold">
                Không tìm thấy truyện phù hợp
              </p>
              <p
                className={`mt-1 text-sm ${
                  isDark ? "text-zinc-400" : "text-slate-500"
                }`}
              >
                Thử đổi từ khóa tìm kiếm hoặc bỏ bớt bộ lọc.
              </p>
              {hasActiveFilter && (
                <button
                  onClick={resetFilters}
                  className={`mt-4 rounded-full px-5 py-2 text-xs font-semibold text-white ${
                    isDark ? "bg-[#F06436]" : "bg-[#2563EB]"
                  }`}
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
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
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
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

          {data && data.pagination.totalPages > 1 && (
            <PaginationBar
              page={data.pagination.page}
              totalPages={data.pagination.totalPages}
              isDark={isDark}
              onChange={(nextPage) => {
                setPage(nextPage);
                scrollToCatalog();
              }}
            />
          )}
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`mt-12 border-t py-6 text-center text-xs ${
          isDark
            ? "border-white/8 bg-[#121215] text-zinc-400"
            : "border-slate-200 bg-white text-slate-500"
        }`}
      >
        <p className={`font-semibold ${isDark ? "text-zinc-200" : "text-slate-700"}`}>
          NovelBook — Web đọc truyện trực tiếp từ Hugging Face Storage Bucket
        </p>
        {health && (
          <p className="mt-1 inline-flex flex-wrap items-center justify-center gap-1.5">
            <Database className="h-3.5 w-3.5" />
            <a
              href={health.bucketUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                isDark ? "text-[#FF7D54]" : "text-[#2563EB]"
              }`}
            >
              {health.bucketId}
              <ExternalLink className="h-3 w-3" />
            </a>
            <span>
              · {health.novelCount} truyện · {health.withCoverCount} ảnh bìa ·{" "}
              {health.totalChapters.toLocaleString("vi-VN")} chương
            </span>
          </p>
        )}
      </footer>
    </div>
  );
}

function NovelCard({
  novel,
  isDark,
  bookmarked,
  readingChapter,
  onOpen,
  onToggleBookmark,
}: {
  novel: NovelSummary;
  isDark: boolean;
  bookmarked: boolean;
  readingChapter?: number;
  onOpen: () => void;
  onToggleBookmark: () => void;
}) {
  const isHot = novel.chapterCount >= 1000;
  return (
    <article className="group flex flex-col">
      <div className="relative transition-transform duration-300 group-hover:-translate-y-1">
        <button onClick={onOpen} className="block w-full text-left">
          <BookCover novel={novel} />
        </button>

        <div className="pointer-events-none absolute top-2 left-2 flex flex-col gap-1">
          {isHot && (
            <span className="inline-flex w-fit items-center gap-0.5 rounded-full bg-gradient-to-r from-[#F06436] to-[#FF855E] px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
              <Flame className="h-2.5 w-2.5 fill-current" />
              HOT
            </span>
          )}
          {novel.status === "Hoàn Thành" && (
            <span className="w-fit rounded-md bg-emerald-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              Full
            </span>
          )}
          {novel.language === "zh" && (
            <span className="w-fit rounded-md bg-amber-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
              Raw
            </span>
          )}
        </div>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleBookmark();
          }}
          className={`absolute top-2 right-2 rounded-full p-1.5 backdrop-blur-xs transition ${
            bookmarked
              ? isDark
                ? "bg-[#F06436] text-white shadow-sm"
                : "bg-[#2563EB] text-white shadow-sm"
              : "bg-black/55 text-white/90 opacity-0 group-hover:opacity-100 hover:bg-black/80"
          }`}
          title={bookmarked ? "Bỏ khỏi tủ truyện" : "Lưu vào tủ truyện"}
        >
          <Bookmark className={`h-3.5 w-3.5 ${bookmarked ? "fill-current" : ""}`} />
        </button>

        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between">
          <span className="rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            {novel.chapterCount.toLocaleString("vi-VN")} ch
          </span>
          {readingChapter !== undefined && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs ${
                isDark ? "bg-[#F06436]" : "bg-[#2563EB]"
              }`}
            >
              Ch.{readingChapter}
            </span>
          )}
        </div>
      </div>

      <button
        onClick={onOpen}
        className={`mt-2.5 text-left text-sm font-bold leading-snug transition-colors line-clamp-2 ${
          isDark
            ? "text-zinc-100 group-hover:text-[#FF7D54]"
            : "text-slate-900 group-hover:text-[#2563EB]"
        }`}
        title={novel.title}
      >
        {novel.title}
      </button>
      <p
        className={`mt-0.5 text-xs truncate ${
          isDark ? "text-zinc-400" : "text-slate-500"
        }`}
        title={novel.author}
      >
        {novel.author}
      </p>
    </article>
  );
}

function NovelListItem({
  novel,
  isDark,
  bookmarked,
  readingChapter,
  onOpen,
  onRead,
  onToggleBookmark,
}: {
  novel: NovelSummary;
  isDark: boolean;
  bookmarked: boolean;
  readingChapter?: number;
  onOpen: () => void;
  onRead: () => void;
  onToggleBookmark: () => void;
}) {
  return (
    <article
      className={`flex gap-4 rounded-2xl border p-4 transition ${
        isDark
          ? "border-white/8 bg-[#17171A] hover:border-white/15"
          : "border-slate-200 bg-white hover:border-blue-200 shadow-2xs"
      }`}
    >
      <button onClick={onOpen} className="w-24 shrink-0">
        <BookCover novel={novel} size="sm" />
      </button>
      <div className="min-w-0 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <button
            onClick={onOpen}
            className={`text-left text-base font-bold line-clamp-1 ${
              isDark
                ? "text-zinc-100 hover:text-[#FF7D54]"
                : "text-slate-900 hover:text-[#2563EB]"
            }`}
          >
            {novel.title}
          </button>
          <button
            onClick={onToggleBookmark}
            className={`shrink-0 rounded-lg p-1.5 transition ${
              bookmarked
                ? isDark
                  ? "bg-[#F06436]/15 text-[#FF7D54]"
                  : "bg-blue-50 text-[#2563EB]"
                : isDark
                ? "text-zinc-500 hover:bg-white/8 hover:text-zinc-200"
                : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            }`}
          >
            <Bookmark className={`h-4 w-4 ${bookmarked ? "fill-current" : ""}`} />
          </button>
        </div>

        <div
          className={`mt-1 flex flex-wrap items-center gap-2 text-xs ${
            isDark ? "text-zinc-400" : "text-slate-500"
          }`}
        >
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              isDark ? "text-zinc-300" : "text-slate-700"
            }`}
          >
            <User className="h-3 w-3" />
            {novel.author}
          </span>
          <span>·</span>
          <span>{novel.chapterCount.toLocaleString("vi-VN")} chương</span>
          <span>·</span>
          <span
            className={
              novel.status === "Hoàn Thành"
                ? "font-semibold text-emerald-500"
                : isDark
                ? "font-semibold text-[#FF7D54]"
                : "font-semibold text-[#2563EB]"
            }
          >
            {novel.status}
          </span>
        </div>

        <p
          className={`mt-2 text-xs leading-relaxed line-clamp-2 ${
            isDark ? "text-zinc-400" : "text-slate-600"
          }`}
        >
          {novel.description ||
            "Bấm để xem mục lục và đọc trực tiếp từ kho dữ liệu."}
        </p>

        <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {novel.tags.slice(0, 3).map((t) => (
              <span
                key={t}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  isDark
                    ? "bg-white/6 text-zinc-300"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                #{t}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpen}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                isDark
                  ? "border-white/12 text-zinc-300 hover:bg-white/8"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50"
              }`}
            >
              Mục lục
            </button>
            <button
              onClick={onRead}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold text-white ${
                isDark
                  ? "bg-[#F06436] hover:bg-[#DC5528]"
                  : "bg-[#2563EB] hover:bg-[#1D4ED8]"
              }`}
            >
              {readingChapter ? `Đọc Ch.${readingChapter}` : "Đọc ngay"}
            </button>
          </div>
        </div>
      </div>
    </article>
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
    <div className="flex flex-wrap items-center justify-center gap-1.5 pt-4 pb-4">
      <button
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
        className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-2 text-xs font-semibold disabled:opacity-35 ${
          isDark
            ? "border-white/10 bg-[#17171A] text-zinc-200 hover:bg-white/8"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        <ChevronLeft className="h-4 w-4" />
        Trước
      </button>

      {pages.map((p, idx) =>
        p === "..." ? (
          <span key={`dots-${idx}`} className="px-2 text-xs opacity-50">
            ...
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onChange(p)}
            className={`min-w-8 rounded-full px-3 py-2 text-xs font-semibold transition ${
              p === page
                ? isDark
                  ? "bg-[#F06436] text-white"
                  : "bg-[#2563EB] text-white"
                : isDark
                ? "border border-white/10 bg-[#17171A] text-zinc-300 hover:bg-white/8"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {p}
          </button>
        )
      )}

      <button
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
        className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-2 text-xs font-semibold disabled:opacity-35 ${
          isDark
            ? "border-white/10 bg-[#17171A] text-zinc-200 hover:bg-white/8"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        }`}
      >
        Sau
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
