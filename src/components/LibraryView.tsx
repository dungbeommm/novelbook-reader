import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  RefreshCw,
  Shuffle,
  Trophy,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchNovels, getCoverUrl } from "../api";
import type {
  BucketStatus,
  LibraryState,
  NovelsResponse,
  NovelSummary,
} from "../types";
import type { CatalogRouteParams } from "../utils/routes";
import {
  extractCoverThemeSeed,
  type CoverHueSeed,
} from "../utils/coverTheme";
import {
  computeCircularOffset,
  deduplicateSpotlightNovels,
  getFanTransform,
} from "../utils/spotlight";
import { BookCover } from "./BookCover";
import { NovelCard } from "./NovelCard";

interface LibraryViewProps {
  uiTheme: "dark" | "light";
  health: BucketStatus | null;
  library: LibraryState;
  onTagsLoaded?: (tags: Array<{ name: string; count: number }>) => void;
  onAccentSeedChange?: (seed: CoverHueSeed) => void;
  onOpenCatalog: (params?: CatalogRouteParams) => void;
  onOpenNovel: (slug: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
  onOpenShelf: () => void;
}

export function LibraryView({
  uiTheme,
  health,
  library,
  onTagsLoaded,
  onAccentSeedChange,
  onOpenCatalog,
  onOpenNovel,
  onReadChapter,
  onToggleBookmark,
  onOpenShelf,
}: LibraryViewProps) {
  const isDark = uiTheme === "dark";

  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [spotlightPaused, setSpotlightPaused] = useState(false);
  const [hoveredCardIdx, setHoveredCardIdx] = useState<number | null>(null);
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  const [data, setData] = useState<NovelsResponse | null>(null);
  const [completedNovels, setCompletedNovels] = useState<NovelSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsCompactViewport(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      fetchNovels({ sort: "updated", page: 1, limit: 12 }),
      fetchNovels({
        status: "Hoàn Thành",
        sort: "chapters",
        page: 1,
        limit: 6,
      }),
    ])
      .then(([homeRes, completedRes]) => {
        if (!active) return;
        setData(homeRes);
        setCompletedNovels(completedRes.items || []);
        if (homeRes.facets?.tags?.length) {
          onTagsLoaded?.(homeRes.facets.tags);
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
  }, [health?.lastSyncedAt]);

  const featured = useMemo(
    () => deduplicateSpotlightNovels(data?.featured || []),
    [data?.featured]
  );
  const rankings = data?.rankings || [];

  const activeCount = featured.length || 1;
  const safeIdx = spotlightIdx % activeCount;
  const activeSpotlight = featured[safeIdx];

  const goToSpotlight = useCallback(
    (nextIndex: number, explicitDir?: 1 | -1) => {
      if (featured.length <= 1) return;
      const normalized =
        ((nextIndex % featured.length) + featured.length) % featured.length;
      if (normalized === safeIdx) return;
      if (explicitDir) {
        setSlideDir(explicitDir);
      } else {
        const forwardDist =
          (normalized - safeIdx + featured.length) % featured.length;
        setSlideDir(forwardDist <= featured.length / 2 ? 1 : -1);
      }
      setSpotlightIdx(normalized);
    },
    [featured.length, safeIdx]
  );

  useEffect(() => {
    if (featured.length <= 1 || spotlightPaused) return;
    const t = window.setTimeout(() => {
      setSlideDir(1);
      setSpotlightIdx((i) => (i + 1) % featured.length);
    }, 7000);
    return () => window.clearTimeout(t);
  }, [featured.length, spotlightPaused, safeIdx]);

  const bookmarkSet = new Set(library.bookmarks);
  const historyMap = new Map(library.history.map((h) => [h.slug, h]));
  const recentHistory = library.history.slice(0, 3);

  const handleOpenRandom = () => {
    const pool = [...(data?.items || []), ...completedNovels];
    if (pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      onOpenNovel(pick.slug);
    }
  };

  useEffect(() => {
    if (!activeSpotlight || !onAccentSeedChange) return;
    let active = true;
    extractCoverThemeSeed(activeSpotlight).then((seed) => {
      if (active) onAccentSeedChange(seed);
    });
    return () => {
      active = false;
    };
  }, [activeSpotlight, onAccentSeedChange]);

  const accentBg =
    "bg-[var(--nb-accent)] hover:bg-[var(--nb-accent-hover)]";
  const accentText = "text-[var(--nb-accent-text)]";
  const accentSolid = "bg-[var(--nb-accent)]";

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartXRef.current = e.clientX;
    didDragRef.current = false;
  };

  const handleDeckPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (Math.abs(dx) > 42) {
      didDragRef.current = true;
      if (dx < 0) {
        goToSpotlight(safeIdx + 1, 1);
      } else {
        goToSpotlight(safeIdx - 1, -1);
      }
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    }
  };

  return (
    <div
      className={`min-h-[calc(100vh-57px)] transition-colors duration-200 ${
        isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#FBFBF9] text-stone-900"
      }`}
    >
      <main className="animate-page-enter mx-auto max-w-[1160px] space-y-10 px-4 py-7 sm:px-6">
        {/* Syncing banner on empty cold start */}
        {health?.syncing && health.novelCount === 0 && (
          <div
            className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${
              isDark
                ? "border-[#EB5E28]/30 bg-[#EB5E28]/10 text-orange-200"
                : "border-[#F3D5C8] bg-[#FDF5F2] text-stone-800"
            }`}
          >
            <RefreshCw
              className={`h-4 w-4 shrink-0 animate-spin ${accentText}`}
            />
            <span>Đang đồng bộ danh mục truyện...</span>
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
            Lỗi tải dữ liệu: {error}
          </div>
        )}

        {/* HERO SPOTLIGHT ("BTV Đề Cử" + Silky 60fps 3D Fanned Book Deck) */}
        {activeSpotlight && (
          <section
            onMouseEnter={() => setSpotlightPaused(true)}
            onMouseLeave={() => {
              setSpotlightPaused(false);
              setHoveredCardIdx(null);
            }}
            style={{
              backgroundImage: `radial-gradient(620px circle at 76% 42%, var(--nb-accent-glow), transparent 72%)`,
            }}
            className={`relative overflow-hidden rounded-3xl border transition-all duration-500 ${
              isDark
                ? "border-white/8 bg-[#141418]"
                : "border-stone-200/85 bg-white"
            }`}
          >
            {/* Crossfading Ambient Cover Halo */}
            {featured.map((item, idx) =>
              item.hasCover ? (
                <img
                  key={`ambient-${item.slug}`}
                  src={getCoverUrl(item.slug)}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className={`pointer-events-none absolute right-0 top-0 h-full w-2/3 scale-125 object-cover blur-3xl transition-opacity duration-700 ease-out ${
                    idx === safeIdx
                      ? isDark
                        ? "opacity-[0.20]"
                        : "opacity-[0.11]"
                      : "opacity-0"
                  }`}
                />
              ) : null
            )}
            <div
              className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${
                isDark
                  ? "from-[#141316] via-[#151417]/88 to-transparent"
                  : "from-[#FBF7F4] via-[#FFFFFF]/88 to-transparent"
              }`}
            />

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 p-6 sm:p-9 lg:grid-cols-12">
              <div className="flex flex-col justify-between space-y-5 lg:col-span-6">
                {/* Directional Animated Copy Stack */}
                <div
                  key={activeSpotlight.slug}
                  className={`min-h-[228px] space-y-4 ${
                    slideDir === 1
                      ? "animate-spotlight-next"
                      : "animate-spotlight-prev"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className={accentText}>
                      BTV Đề Cử · {String(safeIdx + 1).padStart(2, "0")}/
                      {String(featured.length).padStart(2, "0")}
                    </span>
                    <span
                      className={isDark ? "text-zinc-600" : "text-stone-300"}
                      aria-hidden="true"
                    >
                      ·
                    </span>
                    <span
                      className={isDark ? "text-zinc-400" : "text-stone-500"}
                    >
                      {activeSpotlight.status}
                    </span>
                    <span
                      className={isDark ? "text-zinc-600" : "text-stone-300"}
                      aria-hidden="true"
                    >
                      ·
                    </span>
                    <span
                      className={`tabular-nums ${
                        isDark ? "text-zinc-400" : "text-stone-500"
                      }`}
                    >
                      {activeSpotlight.chapterCount.toLocaleString("vi-VN")}{" "}
                      chương
                    </span>
                  </div>

                  <h1 className="text-2xl font-bold leading-[1.18] tracking-[-0.02em] text-balance sm:text-4xl">
                    <button
                      onClick={() => onOpenNovel(activeSpotlight.slug)}
                      className={`text-left line-clamp-2 transition-colors ${
                        isDark
                          ? "text-white hover:text-[#FF7D50]"
                          : "text-stone-900 hover:text-[#C84316]"
                      }`}
                    >
                      {activeSpotlight.title}
                    </button>
                  </h1>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      onClick={() =>
                        onOpenCatalog({ search: activeSpotlight.author })
                      }
                      className={`font-semibold transition-colors ${
                        isDark
                          ? "text-zinc-200 hover:text-[#FF7D50]"
                          : "text-stone-700 hover:text-[#C84316]"
                      }`}
                    >
                      {activeSpotlight.author}
                    </button>
                    {activeSpotlight.tags.slice(0, 3).map((tag) => (
                      <button
                        key={tag}
                        onClick={() => onOpenCatalog({ tag })}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                          isDark
                            ? "bg-white/8 text-zinc-300 hover:bg-white/14 hover:text-white"
                            : "bg-stone-100 text-stone-600 hover:bg-[#FDF4F0] hover:text-[#C84316]"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>

                  <p
                    className={`text-[14.5px] leading-relaxed line-clamp-3 ${
                      isDark ? "text-zinc-400" : "text-stone-600"
                    }`}
                  >
                    {activeSpotlight.description}
                  </p>
                </div>

                {/* Primary CTA Row (stable position, no vertical jump) */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => onReadChapter(activeSpotlight.slug, 1)}
                    className={`inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] ${accentBg}`}
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>Đọc ngay</span>
                  </button>
                  <button
                    onClick={() => onOpenNovel(activeSpotlight.slug)}
                    className={`inline-flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-semibold transition-all duration-200 active:scale-[0.98] ${
                      isDark
                        ? "border-white/14 bg-white/5 text-zinc-100 hover:bg-white/10"
                        : "border-stone-200 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50"
                    }`}
                  >
                    <span>Chi tiết</span>
                  </button>
                  <button
                    onClick={() => onToggleBookmark(activeSpotlight.slug)}
                    className={`inline-flex h-11 items-center gap-2 rounded-full border px-5 text-sm font-semibold transition-all duration-300 active:scale-[0.98] ${
                      bookmarkSet.has(activeSpotlight.slug)
                        ? "border-[var(--nb-accent-border)] bg-[var(--nb-accent-soft)] text-[var(--nb-accent-text)]"
                        : isDark
                        ? "border-white/14 bg-white/5 text-zinc-100 hover:bg-white/10"
                        : "border-stone-200 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50"
                    }`}
                  >
                    <Bookmark
                      className={`h-4 w-4 ${
                        bookmarkSet.has(activeSpotlight.slug)
                          ? "fill-current"
                          : ""
                      }`}
                    />
                    <span>
                      {bookmarkSet.has(activeSpotlight.slug)
                        ? "Đã lưu trong tủ"
                        : "Thêm vào tủ"}
                    </span>
                  </button>
                </div>

                {/* Progress Indicators + Smooth Prev/Next Controls */}
                {featured.length > 1 && (
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2">
                      {featured.map((item, idx) => {
                        const isActive = idx === safeIdx;
                        return (
                          <button
                            key={item.slug}
                            onClick={() => goToSpotlight(idx)}
                            aria-label={`Xem truyện đề cử ${idx + 1}`}
                            aria-current={isActive ? "true" : undefined}
                            className={`relative h-1.5 overflow-hidden rounded-full transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                              isActive
                                ? isDark
                                  ? "w-9 bg-white/20"
                                  : "w-9 bg-stone-300/80"
                                : isDark
                                ? "w-3.5 bg-white/20 hover:bg-white/40"
                                : "w-3.5 bg-stone-300/90 hover:bg-stone-400"
                            }`}
                          >
                            {isActive && (
                              <span
                                key={`prog-${safeIdx}`}
                                style={{
                                  animationPlayState: spotlightPaused
                                    ? "paused"
                                    : "running",
                                }}
                                className={`animate-spotlight-progress absolute inset-0 rounded-full ${accentSolid}`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => goToSpotlight(safeIdx - 1, -1)}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 ${
                          isDark
                            ? "border-white/12 bg-white/5 text-zinc-300 hover:border-white/25 hover:bg-white/12 hover:text-white"
                            : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900"
                        }`}
                        aria-label="Slide trước"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => goToSpotlight(safeIdx + 1, 1)}
                        className={`flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 ${
                          isDark
                            ? "border-white/12 bg-white/5 text-zinc-300 hover:border-white/25 hover:bg-white/12 hover:text-white"
                            : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900"
                        }`}
                        aria-label="Slide tiếp theo"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Right 3D Fanned Cover Deck — Stable DOM keys for continuous 60fps GPU glides */}
              <div
                onPointerDown={handleDeckPointerDown}
                onPointerUp={handleDeckPointerUp}
                className="relative flex h-[290px] touch-pan-y select-none items-center justify-center sm:h-[330px] lg:col-span-6"
              >
                {featured.map((item, idx) => {
                  const offset = computeCircularOffset(
                    idx,
                    safeIdx,
                    featured.length
                  );
                  const slot = getFanTransform(offset, isCompactViewport);
                  const isFront = offset === 0;
                  const isHovered = hoveredCardIdx === idx;
                  const hoverLiftY = isHovered ? (isFront ? -6 : -10) : 0;
                  const hoverScale = isHovered
                    ? isFront
                      ? 1.025
                      : slot.scale + 0.03
                    : slot.scale;
                  const hoverShiftX =
                    isHovered && !isFront ? (offset > 0 ? 8 : -8) : 0;

                  return (
                    <button
                      key={item.slug}
                      onMouseEnter={() => setHoveredCardIdx(idx)}
                      onMouseLeave={() => setHoveredCardIdx(null)}
                      onClick={() => {
                        if (didDragRef.current) return;
                        if (isFront) {
                          onOpenNovel(item.slug);
                        } else {
                          goToSpotlight(idx, offset < 0 ? -1 : 1);
                        }
                      }}
                      tabIndex={slot.visible ? 0 : -1}
                      aria-hidden={!slot.visible}
                      style={{
                        zIndex: isHovered && !isFront ? slot.zIndex + 2 : slot.zIndex,
                        opacity: isHovered && !isFront ? Math.min(1, slot.opacity + 0.14) : slot.opacity,
                        pointerEvents: slot.visible ? "auto" : "none",
                        filter: `brightness(${isHovered ? 1 : slot.brightness})`,
                        transform: `translate3d(${slot.x + hoverShiftX}px, ${
                          slot.y + hoverLiftY
                        }px, 0) rotate(${slot.rotate}deg) scale(${hoverScale})`,
                      }}
                      className="spotlight-card-motion absolute w-40 cursor-pointer rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C84316] sm:w-48"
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
                            ? isDark
                              ? "shadow-[0_28px_56px_-14px_rgba(0,0,0,0.88)] ring-1 ring-white/20"
                              : "shadow-[0_26px_52px_-14px_rgba(28,25,23,0.34)] ring-1 ring-black/8"
                            : isDark
                            ? "shadow-[0_18px_36px_-12px_rgba(0,0,0,0.75)] ring-1 ring-white/10"
                            : "shadow-[0_16px_32px_-12px_rgba(28,25,23,0.2)] ring-1 ring-black/6"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* "Đang đọc dở" Strip */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold tracking-tight">
              Đang đọc dở
            </h2>
            {recentHistory.length > 0 && (
              <button
                onClick={onOpenShelf}
                className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${accentText}`}
              >
                Xem tủ truyện
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {recentHistory.length > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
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
                    className={`group flex items-center gap-3.5 rounded-2xl border p-3.5 transition-all duration-200 hover:-translate-y-0.5 ${
                      isDark
                        ? "border-white/8 bg-[#16161A] hover:border-white/16"
                        : "border-stone-200/85 bg-white hover:border-[#E8BCAA]"
                    }`}
                  >
                    <button
                      onClick={() => onOpenNovel(item.slug)}
                      className="w-12 shrink-0"
                    >
                      <BookCover novel={item.novel} size="xs" zoomOnHover />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        onClick={() => onOpenNovel(item.slug)}
                        className={`text-left text-sm font-bold line-clamp-1 transition-colors ${
                          isDark
                            ? "text-zinc-100 hover:text-[#FF7D50]"
                            : "text-stone-900 hover:text-[#C84316]"
                        }`}
                      >
                        {item.novel.title}
                      </button>
                      <p
                        className={`mt-0.5 text-xs line-clamp-1 ${
                          isDark ? "text-zinc-400" : "text-stone-500"
                        }`}
                      >
                        {item.chapterTitle}
                      </p>
                      <div className="mt-2.5 flex items-center gap-2.5">
                        <div
                          className={`h-1.5 flex-1 overflow-hidden rounded-full ${
                            isDark ? "bg-white/10" : "bg-stone-100"
                          }`}
                        >
                          <div
                            className={`h-full rounded-full ${accentSolid}`}
                            style={{ width: `${Math.max(4, progressPct)}%` }}
                          />
                        </div>
                        <button
                          onClick={() =>
                            onReadChapter(item.slug, item.chapterIndex)
                          }
                          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold text-white transition active:scale-95 ${accentBg}`}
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
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-4 ${
                isDark
                  ? "border-white/8 bg-[#16161A]"
                  : "border-stone-200/85 bg-white"
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isDark
                      ? "bg-[#EB5E28]/15 text-[#FF7D50]"
                      : "bg-[#FDF5F2] text-[#C84316]"
                  }`}
                >
                  <BookOpen className="h-4.5 w-4.5" />
                </div>
                <p
                  className={`text-sm ${
                    isDark ? "text-zinc-300" : "text-stone-600"
                  }`}
                >
                  Chọn truyện bất kỳ để bắt đầu đọc — lịch sử và vị trí đọc sẽ
                  tự động được lưu lại
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleOpenRandom}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white transition active:scale-95 ${accentBg}`}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Đọc ngẫu nhiên
                </button>
                <button
                  onClick={onOpenShelf}
                  className={`rounded-full border px-4 py-2 text-xs font-semibold transition active:scale-95 ${
                    isDark
                      ? "border-white/12 bg-white/5 text-zinc-200 hover:bg-white/10"
                      : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  Tủ truyện
                </button>
              </div>
            </div>
          )}
        </section>

        {/* TWO-COLUMN SHOWCASE: "Mới cập nhật" (left) + "Bảng xếp hạng" (right) */}
        {loading && !data ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="animate-pulse space-y-2.5">
                <div
                  className={`aspect-[2/3] w-full rounded-xl ${
                    isDark ? "bg-white/8" : "bg-stone-200/80"
                  }`}
                />
                <div
                  className={`h-3.5 w-4/5 rounded ${
                    isDark ? "bg-white/8" : "bg-stone-200/80"
                  }`}
                />
              </div>
            ))}
          </div>
        ) : (
          data &&
          data.items.length > 0 && (
            <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              {/* Left 8 cols: Mới cập nhật */}
              <div className="space-y-4 lg:col-span-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-[18px] font-bold tracking-tight">
                    Mới cập nhật
                  </h2>
                  <button
                    onClick={() => onOpenCatalog({ sort: "updated" })}
                    className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${accentText}`}
                  >
                    Xem tất cả
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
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
              <div className="space-y-4 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy className={`h-4 w-4 ${accentText}`} />
                    <h2 className="text-[18px] font-bold tracking-tight">
                      Bảng xếp hạng
                    </h2>
                  </div>
                  <button
                    onClick={() => onOpenCatalog({ sort: "chapters" })}
                    className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${accentText}`}
                  >
                    Xem tất cả
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div
                  className={`divide-y rounded-2xl border ${
                    isDark
                      ? "divide-white/6 border-white/8 bg-[#16161A]"
                      : "divide-stone-100 border-stone-200/85 bg-white"
                  }`}
                >
                  {rankings.slice(0, 9).map((novel, idx) => {
                    const rankNum = String(idx + 1).padStart(2, "0");
                    const rankColor =
                      idx === 0
                        ? isDark
                          ? "text-[#FF7D50]"
                          : "text-[#C84316]"
                        : idx === 1
                        ? "text-amber-500"
                        : idx === 2
                        ? "text-emerald-600 dark:text-emerald-400"
                        : isDark
                        ? "text-zinc-500"
                        : "text-stone-400";
                    return (
                      <button
                        key={novel.slug}
                        onClick={() => onOpenNovel(novel.slug)}
                        className={`group flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                          isDark ? "hover:bg-white/4" : "hover:bg-stone-50/90"
                        }`}
                      >
                        <span
                          className={`w-6 shrink-0 font-mono-code text-sm font-bold tabular-nums ${rankColor}`}
                        >
                          {rankNum}
                        </span>
                        <div className="w-10 shrink-0">
                          <BookCover
                            novel={novel}
                            size="xs"
                            zoomOnHover
                            className="rounded-lg"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-[13px] font-semibold transition-colors ${
                              isDark
                                ? "text-zinc-100 group-hover:text-[#FF7D50]"
                                : "text-stone-900 group-hover:text-[#C84316]"
                            }`}
                          >
                            {novel.title}
                          </p>
                          <p
                            className={`mt-0.5 truncate text-[11.5px] tabular-nums ${
                              isDark ? "text-zinc-400" : "text-stone-500"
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
          )
        )}

        {/* NEW CURATED SECTION 1: "Truyện đã hoàn thành" (Replaces full catalog on Home) */}
        {completedNovels.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-[18px] font-bold tracking-tight">
                  Truyện đã hoàn thành
                </h2>
              </div>
              <button
                onClick={() =>
                  onOpenCatalog({ status: "Hoàn Thành", sort: "chapters" })
                }
                className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${accentText}`}
              >
                Xem tất cả
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
              {completedNovels.map((novel) => (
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
          </section>
        )}

        {/* NEW CURATED SECTION 2: "Khám phá theo thể loại" + CTA to dedicated /kho-truyen */}
        {data && data.facets.tags.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Compass className={`h-4.5 w-4.5 ${accentText}`} />
                <h2 className="text-[18px] font-bold tracking-tight">
                  Khám phá theo thể loại
                </h2>
              </div>
              <button
                onClick={() => onOpenCatalog({})}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
                  isDark
                    ? "border-white/12 bg-white/5 text-zinc-200 hover:border-[#EB5E28]/50 hover:text-[#FF7D50]"
                    : "border-stone-200 bg-white text-stone-700 hover:border-[#C84316]/40 hover:text-[#C84316]"
                }`}
              >
                <span>
                  Mở toàn bộ kho truyện
                  {health ? ` (${health.novelCount})` : ""}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {data.facets.tags.slice(0, 12).map((t) => (
                <button
                  key={t.name}
                  onClick={() => onOpenCatalog({ tag: t.name })}
                  className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.985] ${
                    isDark
                      ? "border-white/8 bg-[#16161A] hover:border-[#EB5E28]/40 hover:bg-[#1B1A1F]"
                      : "border-stone-200/85 bg-white hover:border-[#E8BCAA] hover:bg-[#FDF8F5]"
                  }`}
                >
                  <span
                    className={`truncate text-sm font-semibold transition-colors ${
                      isDark
                        ? "text-zinc-100 group-hover:text-[#FF7D50]"
                        : "text-stone-900 group-hover:text-[#C84316]"
                    }`}
                  >
                    {t.name}
                  </span>
                  <div
                    className={`mt-2 flex items-center justify-between text-xs tabular-nums ${
                      isDark ? "text-zinc-500" : "text-stone-500"
                    }`}
                  >
                    <span>{t.count} truyện</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer
        className={`mt-14 border-t py-6 text-center text-xs ${
          isDark
            ? "border-white/8 bg-[#121215] text-zinc-400"
            : "border-stone-200/80 bg-white text-stone-500"
        }`}
      >
        <p className={`font-semibold ${isDark ? "text-zinc-200" : "text-stone-700"}`}>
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
