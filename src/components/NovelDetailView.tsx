import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchNovelDetail } from "../api";
import type { LibraryState, NovelDetail } from "../types";
import {
  extractCoverThemeSeed,
  type CoverHueSeed,
} from "../utils/coverTheme";
import {
  computeChapterChunkLabels,
  filterAndSortChapters,
  formatChapterLabel,
  formatRelativeTimeVi,
} from "../utils/format";
import { BookCover } from "./BookCover";

interface NovelDetailViewProps {
  uiTheme: "dark" | "light";
  slug: string;
  library: LibraryState;
  onAccentSeedChange?: (seed: CoverHueSeed) => void;
  onBack: () => void;
  onFilterTag: (tag: string) => void;
  onSearchAuthor: (author: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
}

const CHUNK_SIZE = 100;

export function NovelDetailView({
  uiTheme,
  slug,
  library,
  onAccentSeedChange,
  onBack,
  onFilterTag,
  onSearchAuthor,
  onReadChapter,
  onToggleBookmark,
}: NovelDetailViewProps) {
  const isDark = uiTheme === "dark";

  const [novel, setNovel] = useState<NovelDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [chapterSearch, setChapterSearch] = useState("");
  const [reverseOrder, setReverseOrder] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [expandDesc, setExpandDesc] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  const activeChunkRef = useRef<HTMLButtonElement | null>(null);
  const chunkStripRef = useRef<HTMLDivElement | null>(null);
  const [canScrollChunksLeft, setCanScrollChunksLeft] = useState(false);
  const [canScrollChunksRight, setCanScrollChunksRight] = useState(false);

  const updateChunkScrollState = () => {
    const el = chunkStripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollChunksLeft(scrollLeft > 4);
    setCanScrollChunksRight(scrollLeft + clientWidth < scrollWidth - 4);
  };

  const scrollChunksBy = (direction: -1 | 1) => {
    const el = chunkStripRef.current;
    if (!el) return;
    const step = Math.max(200, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setChapterSearch("");
    setChunkIndex(0);
    setReverseOrder(false);
    setExpandDesc(false);
    setShowAllTags(false);

    fetchNovelDetail(slug)
      .then((res) => {
        if (!active) return;
        setNovel(res);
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
  }, [slug]);

  useEffect(() => {
    if (!novel || !onAccentSeedChange) return;
    let active = true;
    extractCoverThemeSeed(novel).then((seed) => {
      if (active) onAccentSeedChange(seed);
    });
    return () => {
      active = false;
    };
  }, [novel, onAccentSeedChange]);

  useEffect(() => {
    activeChunkRef.current?.scrollIntoView({
      behavior: "smooth",
      inline: "nearest",
      block: "nearest",
    });
  }, [chunkIndex]);

  const historyEntry = library.history.find((h) => h.slug === slug);
  const isBookmarked = library.bookmarks.includes(slug);

  const filteredChapters = useMemo(() => {
    if (!novel) return [];
    return filterAndSortChapters(novel.chapters, chapterSearch, reverseOrder);
  }, [novel, chapterSearch, reverseOrder]);

  const chunkLabels = useMemo(
    () => computeChapterChunkLabels(filteredChapters, CHUNK_SIZE),
    [filteredChapters]
  );

  const totalChunks = chunkLabels.length;

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateChunkScrollState);
    const el = chunkStripRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && el
        ? new ResizeObserver(updateChunkScrollState)
        : null;
    if (el && ro) ro.observe(el);
    window.addEventListener("resize", updateChunkScrollState);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", updateChunkScrollState);
    };
  }, [chunkLabels.length]);
  const safeChunk = Math.min(chunkIndex, totalChunks - 1);
  const visibleChapters = filteredChapters.slice(
    safeChunk * CHUNK_SIZE,
    (safeChunk + 1) * CHUNK_SIZE
  );

  if (loading) {
    return (
      <div
        className={`min-h-screen transition-colors duration-200 ${
          isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#FBFBF9] text-stone-900"
        }`}
      >
        <div className="mx-auto max-w-[1160px] animate-pulse px-4 py-8 sm:px-6">
          <div className="grid grid-cols-1 gap-9 md:grid-cols-[256px_minmax(0,1fr)] lg:grid-cols-[272px_minmax(0,1fr)] lg:gap-12">
            <div className="space-y-3.5">
              <div
                className={`aspect-[2/3] w-full rounded-2xl ${
                  isDark ? "bg-white/8" : "bg-stone-200/80"
                }`}
              />
              <div
                className={`h-12 w-full rounded-full ${
                  isDark ? "bg-white/8" : "bg-stone-200/80"
                }`}
              />
              <div
                className={`h-12 w-full rounded-full ${
                  isDark ? "bg-white/6" : "bg-stone-200/60"
                }`}
              />
            </div>
            <div className="space-y-5 pt-1">
              <div
                className={`h-10 w-3/4 rounded-xl ${
                  isDark ? "bg-white/8" : "bg-stone-200/80"
                }`}
              />
              <div
                className={`h-5 w-40 rounded-lg ${
                  isDark ? "bg-white/6" : "bg-stone-200/60"
                }`}
              />
              <div className="space-y-2.5 pt-3">
                <div
                  className={`h-4 w-full rounded ${
                    isDark ? "bg-white/6" : "bg-stone-200/70"
                  }`}
                />
                <div
                  className={`h-4 w-5/6 rounded ${
                    isDark ? "bg-white/6" : "bg-stone-200/70"
                  }`}
                />
              </div>
              <div
                className={`h-14 w-full rounded-2xl ${
                  isDark ? "bg-white/6" : "bg-stone-200/60"
                }`}
              />
              <div
                className={`h-72 w-full rounded-2xl ${
                  isDark ? "bg-white/5" : "bg-stone-200/50"
                }`}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !novel) {
    return (
      <div
        className={`flex min-h-screen flex-col items-center justify-center px-4 text-center ${
          isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#FBFBF9] text-stone-900"
        }`}
      >
        <p className="text-base font-semibold text-red-500">
          {error || "Không tìm thấy truyện"}
        </p>
        <button
          onClick={onBack}
          className={`mt-5 inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98] ${
            isDark
              ? "bg-[#EB5E28] hover:bg-[#D44E1B]"
              : "bg-[#C84316] hover:bg-[#AE3710]"
          }`}
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại kho truyện
        </button>
      </div>
    );
  }

  const firstChapterIndex = novel.chapters[0]?.index ?? 1;
  const latestChapter = novel.chapters[novel.chapters.length - 1];
  const startChapterIndex = historyEntry
    ? historyEntry.chapterIndex
    : firstChapterIndex;

  const progressPct =
    historyEntry && novel.chapterCount > 0
      ? Math.min(
          100,
          Math.round((historyEntry.chapterIndex / novel.chapterCount) * 100)
        )
      : 0;

  const visibleTags = showAllTags ? novel.tags : novel.tags.slice(0, 4);
  const hiddenTagCount = Math.max(0, novel.tags.length - 4);
  const hasLongDesc = Boolean(
    novel.description &&
      (novel.description.length > 220 || novel.description.split("\n").length > 3)
  );

  const primaryBtnClass =
    "bg-[var(--nb-accent)] hover:bg-[var(--nb-accent-hover)] text-white shadow-[0_10px_24px_-8px_var(--nb-accent-shadow)]";
  const accentText = "text-[var(--nb-accent-text)]";
  const activePillClass =
    "border-[var(--nb-accent)] bg-[var(--nb-accent)] text-white";

  return (
    <div
      style={{
        backgroundImage:
          "radial-gradient(960px 440px at 18% 0%, var(--nb-accent-glow), transparent 68%)",
      }}
      className={`min-h-[calc(100vh-57px)] pb-16 transition-colors duration-500 ${
        isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#FBFBF9] text-stone-900"
      }`}
    >
      {/* Main Editorial Two-Column Layout (TopNavbar stays fixed above) */}
      <main className="animate-page-enter mx-auto max-w-[1160px] px-4 py-7 sm:px-6 lg:py-9">
        <div className="grid grid-cols-1 items-start gap-9 md:grid-cols-[248px_minmax(0,1fr)] lg:grid-cols-[272px_minmax(0,1fr)] lg:gap-12">
          {/* LEFT RAIL: Cover + Primary/Secondary Stacked CTAs + Clean Spec List */}
          <aside className="mx-auto w-full max-w-[272px] space-y-5 md:sticky md:top-20 md:mx-0">
            {/* Pure Book Cover */}
            <div className="group">
              <BookCover
                novel={novel}
                size="lg"
                zoomOnHover
                className={`rounded-2xl transition-shadow duration-300 ${
                  isDark
                    ? "shadow-[0_20px_44px_-16px_rgba(0,0,0,0.85)] ring-1 ring-white/10"
                    : "shadow-[0_18px_38px_-14px_rgba(28,25,23,0.22)] ring-1 ring-black/6"
                }`}
              />
            </div>

            {/* Stacked Action Buttons */}
            <div className="space-y-2.5">
              {novel.chapters.length > 0 && (
                <button
                  onClick={() => onReadChapter(novel.slug, startChapterIndex)}
                  className={`flex h-12 w-full items-center justify-center gap-2.5 rounded-full px-6 text-[15px] font-semibold transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.985] ${primaryBtnClass}`}
                >
                  <BookOpen className="h-[18px] w-[18px]" />
                  <span className="truncate">
                    {historyEntry
                      ? `Đọc tiếp · Ch.${historyEntry.chapterIndex}`
                      : "Đọc truyện"}
                  </span>
                </button>
              )}

              <button
                onClick={() => onToggleBookmark(novel.slug)}
                className={`flex h-12 w-full items-center justify-center gap-2.5 rounded-full border px-6 text-[15px] font-semibold transition-all duration-300 active:scale-[0.985] ${
                  isBookmarked
                    ? "border-[var(--nb-accent-border)] bg-[var(--nb-accent-soft)] text-[var(--nb-accent-text)]"
                    : isDark
                    ? "border-white/12 bg-[#17171B] text-zinc-100 hover:border-white/22 hover:bg-white/6"
                    : "border-stone-200/95 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50"
                }`}
              >
                <Bookmark
                  className={`h-[17px] w-[17px] transition-transform duration-200 ${
                    isBookmarked ? "fill-current scale-110" : ""
                  }`}
                />
                <span>{isBookmarked ? "Đã lưu trong tủ" : "Thêm vào tủ"}</span>
              </button>
            </div>

            {/* Reading Progress Indicator (only when user has history) */}
            {historyEntry && (
              <div
                className={`rounded-2xl border px-4 py-3 text-xs ${
                  isDark
                    ? "border-white/8 bg-[#17171B]"
                    : "border-stone-200/80 bg-white"
                }`}
              >
                <div className="flex items-center justify-between font-medium">
                  <span className={accentText}>
                    Đang đọc Ch.{historyEntry.chapterIndex}
                  </span>
                  <span className="tabular-nums opacity-70">{progressPct}%</span>
                </div>
                <div
                  className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                    isDark ? "bg-white/10" : "bg-stone-100"
                  }`}
                >
                  <div
                    className="h-full origin-left rounded-full bg-[var(--nb-accent)] transition-all duration-300"
                    style={{ width: `${Math.max(4, progressPct)}%` }}
                  />
                </div>
                {historyEntry.chapterIndex !== firstChapterIndex && (
                  <button
                    onClick={() => onReadChapter(novel.slug, firstChapterIndex)}
                    className={`mt-2 text-[11.5px] font-medium hover:underline ${
                      isDark ? "text-zinc-400" : "text-stone-500"
                    }`}
                  >
                    Đọc lại từ chương đầu
                  </button>
                )}
              </div>
            )}

            {/* Clean Two-Column Metadata Specification Table */}
            <dl className="space-y-3 pt-1 text-[13.5px]">
              <MetaRow label="Tác giả" isDark={isDark}>
                <button
                  onClick={() => onSearchAuthor(novel.author)}
                  className={`text-left font-medium transition-colors ${
                    isDark
                      ? "text-zinc-100 hover:text-[#FF7D50]"
                      : "text-stone-900 hover:text-[#C84316]"
                  }`}
                >
                  {novel.author}
                </button>
              </MetaRow>

              <MetaRow label="Trạng thái" isDark={isDark}>
                <span
                  className={`font-medium ${
                    isDark ? "text-zinc-100" : "text-stone-900"
                  }`}
                >
                  {novel.status}
                </span>
              </MetaRow>

              {novel.tags.length > 0 && (
                <MetaRow label="Thể loại" isDark={isDark} alignTop>
                  <div className="flex flex-wrap gap-1.5">
                    {visibleTags.map((tag) => (
                      <button
                        key={tag}
                        onClick={() => onFilterTag(tag)}
                        className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium transition-colors ${
                          isDark
                            ? "bg-white/8 text-zinc-300 hover:bg-[#EB5E28]/20 hover:text-[#FF7D50]"
                            : "bg-stone-100 text-stone-600 hover:bg-[#FDF4F0] hover:text-[#C84316]"
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                    {hiddenTagCount > 0 && (
                      <button
                        onClick={() => setShowAllTags((v) => !v)}
                        className={`rounded-full px-2 py-0.5 text-[12px] font-medium transition-colors ${accentText} hover:underline`}
                      >
                        {showAllTags ? "Ít hơn" : `+${hiddenTagCount}`}
                      </button>
                    )}
                  </div>
                </MetaRow>
              )}

              <MetaRow label="Chương" isDark={isDark}>
                <span
                  className={`font-medium tabular-nums ${
                    isDark ? "text-zinc-100" : "text-stone-900"
                  }`}
                >
                  {novel.chapterCount.toLocaleString("vi-VN")}
                </span>
              </MetaRow>

              <MetaRow label="Ngôn ngữ" isDark={isDark}>
                <span
                  className={`font-medium ${
                    isDark ? "text-zinc-100" : "text-stone-900"
                  }`}
                >
                  {novel.language === "vi" ? "Tiếng Việt" : "Raw Trung"}
                </span>
              </MetaRow>

              <MetaRow label="Cập nhật" isDark={isDark}>
                <span
                  className={`font-medium tabular-nums ${
                    isDark ? "text-zinc-100" : "text-stone-900"
                  }`}
                >
                  {formatRelativeTimeVi(novel.updatedAt)}
                </span>
              </MetaRow>

              <MetaRow label="Nguồn" isDark={isDark}>
                <a
                  href={novel.hfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1 font-medium transition-colors hover:underline ${accentText}`}
                >
                  <span>HF Bucket</span>
                  <ExternalLink className="h-3 w-3 opacity-80" />
                </a>
              </MetaRow>
            </dl>
          </aside>

          {/* RIGHT MAIN COLUMN: Title, Synopsis, Latest Chapter Bar, Chapter Grid Card */}
          <div className="min-w-0">
            {/* Title & Author Subtitle */}
            <header>
              <h1
                className={`text-2xl font-bold leading-[1.22] tracking-[-0.02em] text-balance sm:text-[32px] lg:text-[36px] ${
                  isDark ? "text-zinc-50" : "text-stone-900"
                }`}
              >
                {novel.title}
              </h1>
              <button
                onClick={() => onSearchAuthor(novel.author)}
                className={`mt-2 text-[15px] font-medium transition-colors ${
                  isDark
                    ? "text-zinc-400 hover:text-[#FF7D50]"
                    : "text-stone-500 hover:text-[#C84316]"
                }`}
              >
                {novel.author}
              </button>
            </header>

            {/* Inline Synopsis Section */}
            <section className="mt-7">
              <h2
                className={`text-[15.5px] font-bold ${
                  isDark ? "text-zinc-100" : "text-stone-900"
                }`}
              >
                Giới thiệu
              </h2>

              {novel.description ? (
                <div className="mt-2.5">
                  <div
                    className={`whitespace-pre-line text-[15px] leading-[1.78] transition-all duration-200 ${
                      isDark ? "text-zinc-300" : "text-stone-600"
                    } ${expandDesc ? "" : "line-clamp-4"}`}
                  >
                    {novel.description}
                  </div>
                  {hasLongDesc && (
                    <button
                      onClick={() => setExpandDesc((v) => !v)}
                      aria-expanded={expandDesc}
                      className={`mt-2.5 inline-flex items-center gap-1 text-[13.5px] font-semibold transition-colors hover:opacity-80 ${accentText}`}
                    >
                      <span>{expandDesc ? "Thu gọn" : "Xem thêm"}</span>
                      <ChevronDown
                        className={`h-4 w-4 transition-transform duration-200 ${
                          expandDesc ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  )}
                </div>
              ) : (
                <p
                  className={`mt-2.5 text-sm italic ${
                    isDark ? "text-zinc-500" : "text-stone-400"
                  }`}
                >
                  Truyện chưa có phần giới thiệu. Bạn có thể chọn chương bên dưới
                  để đọc ngay.
                </p>
              )}
            </section>

            {/* Cover-Adaptive Tinted Latest Chapter Bar */}
            {latestChapter && (
              <button
                onClick={() => onReadChapter(novel.slug, latestChapter.index)}
                className="group mt-6 flex w-full items-center justify-between gap-4 rounded-2xl border border-[var(--nb-accent-border)] bg-[var(--nb-accent-soft)] px-5 py-3.5 text-left transition-all duration-300 hover:brightness-98 active:scale-[0.995]"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-0.5 sm:flex-nowrap">
                  <span
                    className={`shrink-0 text-[13px] font-medium ${
                      isDark ? "text-zinc-400" : "text-stone-500"
                    }`}
                  >
                    Chương mới nhất
                  </span>
                  <span
                    className={`truncate text-[14.5px] font-semibold transition-colors ${
                      isDark
                        ? "text-zinc-100 group-hover:text-[var(--nb-accent-text)]"
                        : "text-stone-900 group-hover:text-[var(--nb-accent-text)]"
                    }`}
                  >
                    {formatChapterLabel(latestChapter)}
                  </span>
                </div>
                <div
                  className={`flex shrink-0 items-center gap-2 text-[13px] ${
                    isDark ? "text-zinc-400" : "text-stone-500"
                  }`}
                >
                  <span className="hidden tabular-nums sm:inline">
                    {formatRelativeTimeVi(novel.updatedAt)}
                  </span>
                  <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </div>
              </button>
            )}

            {/* Elevated Chapter List Card */}
            <section
              className={`mt-6 rounded-2xl border p-5 sm:p-6 ${
                isDark
                  ? "border-white/8 bg-[#16161A]"
                  : "border-stone-200/80 bg-white shadow-[0_1px_4px_rgba(28,25,23,0.03)]"
              }`}
            >
              {/* Card Header */}
              <div className="flex items-baseline justify-between gap-4">
                <h2
                  className={`text-[17px] font-bold tracking-tight ${
                    isDark ? "text-zinc-50" : "text-stone-900"
                  }`}
                >
                  Danh sách chương
                </h2>
                <span
                  className={`text-[13.5px] font-medium tabular-nums ${
                    isDark ? "text-zinc-400" : "text-stone-500"
                  }`}
                >
                  {novel.chapters.length.toLocaleString("vi-VN")} chương
                </span>
              </div>

              {/* Horizontal Scrollable Range Pills (1-100, 101-200, ...) */}
              {totalChunks > 1 && (
                <div className="relative mt-4 flex items-center">
                  <div
                    aria-hidden={!canScrollChunksLeft}
                    className={`pointer-events-none absolute inset-y-0 left-0 z-10 flex w-11 items-center bg-gradient-to-r to-transparent pb-1 transition-opacity duration-200 ${
                      canScrollChunksLeft ? "opacity-100" : "opacity-0"
                    } ${
                      isDark
                        ? "from-[#16161A] via-[#16161A]/90"
                        : "from-white via-white/90"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => scrollChunksBy(-1)}
                      tabIndex={canScrollChunksLeft ? 0 : -1}
                      aria-label="Cuộn danh sách nhóm chương sang trái"
                      className={`group inline-flex h-8 w-6 items-center justify-start transition-colors active:scale-90 ${
                        canScrollChunksLeft
                          ? "pointer-events-auto"
                          : "pointer-events-none"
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
                    ref={chunkStripRef}
                    onScroll={updateChunkScrollState}
                    className="flex w-full items-center gap-2 overflow-x-auto scroll-smooth pb-1 pr-7"
                  >
                    {chunkLabels.map((lbl, idx) => {
                      const active = safeChunk === idx;
                      return (
                        <button
                          key={`${lbl}-${idx}`}
                          ref={active ? activeChunkRef : null}
                          onClick={() => setChunkIndex(idx)}
                          className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-medium tabular-nums transition-all duration-150 active:scale-95 whitespace-nowrap ${
                            active
                              ? activePillClass
                              : isDark
                              ? "border-white/10 bg-transparent text-zinc-400 hover:border-white/25 hover:text-zinc-100"
                              : "border-stone-200 bg-white text-stone-600 hover:border-stone-300 hover:text-stone-900"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    aria-hidden={!canScrollChunksRight}
                    className={`pointer-events-none absolute inset-y-0 right-0 z-10 flex w-11 items-center justify-end bg-gradient-to-l to-transparent pb-1 transition-opacity duration-200 ${
                      canScrollChunksRight ? "opacity-100" : "opacity-0"
                    } ${
                      isDark
                        ? "from-[#16161A] via-[#16161A]/90"
                        : "from-white via-white/90"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => scrollChunksBy(1)}
                      tabIndex={canScrollChunksRight ? 0 : -1}
                      aria-label="Cuộn danh sách nhóm chương sang phải"
                      className={`group inline-flex h-8 w-6 items-center justify-end transition-colors active:scale-90 ${
                        canScrollChunksRight
                          ? "pointer-events-auto"
                          : "pointer-events-none"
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
              )}

              {/* Search Input + Sort Toggle Row */}
              <div className="mt-4 flex items-center gap-2.5">
                <div className="relative flex-1">
                  <Search
                    className={`pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 ${
                      isDark ? "text-zinc-500" : "text-stone-400"
                    }`}
                  />
                  <input
                    type="text"
                    value={chapterSearch}
                    onChange={(e) => {
                      setChapterSearch(e.target.value);
                      setChunkIndex(0);
                    }}
                    placeholder="Tìm số chương hoặc tên chương..."
                    aria-label="Tìm số chương hoặc tên chương"
                    className={`h-10 w-full rounded-full border pl-10 pr-9 text-[13.5px] transition-colors focus:outline-none ${
                      isDark
                        ? "border-white/8 bg-white/5 text-zinc-100 placeholder:text-zinc-500 focus:border-[#EB5E28]/60 focus:bg-[#101013]"
                        : "border-transparent bg-[#F4F3F0] text-stone-800 placeholder:text-stone-400 focus:border-[#C84316]/40 focus:bg-white"
                    }`}
                  />
                  {chapterSearch && (
                    <button
                      onClick={() => {
                        setChapterSearch("");
                        setChunkIndex(0);
                      }}
                      aria-label="Xóa từ khóa tìm chương"
                      className={`absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 transition-colors ${
                        isDark
                          ? "text-zinc-400 hover:bg-white/10 hover:text-white"
                          : "text-stone-400 hover:bg-stone-200/70 hover:text-stone-700"
                      }`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  onClick={() => {
                    setReverseOrder((v) => !v);
                    setChunkIndex(0);
                  }}
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-medium transition-all duration-150 active:scale-95 whitespace-nowrap ${
                    isDark
                      ? "border-white/10 bg-transparent text-zinc-200 hover:border-white/25 hover:bg-white/6"
                      : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
                  }`}
                >
                  <ArrowUpDown className="h-3.5 w-3.5 opacity-75" />
                  <span>{reverseOrder ? "Mới nhất" : "Cũ nhất"}</span>
                </button>
              </div>

              {/* 3-Column Hairline Chapter Grid */}
              {visibleChapters.length === 0 ? (
                <div
                  className={`py-12 text-center text-sm ${
                    isDark ? "text-zinc-500" : "text-stone-400"
                  }`}
                >
                  Không tìm thấy chương khớp với từ khóa &ldquo;{chapterSearch}&rdquo;.
                </div>
              ) : (
                <div
                  key={`${safeChunk}-${reverseOrder}-${chapterSearch}`}
                  className="animate-fade-in mt-3 grid grid-cols-1 gap-x-8 md:grid-cols-2 lg:grid-cols-3"
                >
                  {visibleChapters.map((ch) => {
                    const isCurrent = historyEntry?.chapterIndex === ch.index;
                    const label = formatChapterLabel(ch);
                    return (
                      <button
                        key={`${ch.index}-${ch.file}`}
                        onClick={() => onReadChapter(novel.slug, ch.index)}
                        title={label}
                        className={`group flex min-w-0 items-center justify-between gap-2 border-b py-3 text-left text-[13.5px] transition-colors duration-150 ${
                          isDark ? "border-white/7" : "border-stone-100"
                        } ${
                          isCurrent
                            ? `font-semibold ${accentText}`
                            : isDark
                            ? "text-zinc-300 hover:text-[var(--nb-accent-text)]"
                            : "text-stone-700 hover:text-[var(--nb-accent-text)]"
                        }`}
                      >
                        <span className="truncate transition-transform duration-150 group-hover:translate-x-0.5">
                          {label}
                        </span>
                        {isCurrent && (
                          <span
                            className={`shrink-0 text-[11px] font-semibold ${accentText}`}
                          >
                            Đang đọc
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

function MetaRow({
  label,
  isDark,
  alignTop = false,
  children,
}: {
  label: string;
  isDark: boolean;
  alignTop?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`grid grid-cols-[84px_minmax(0,1fr)] gap-2 ${
        alignTop ? "items-start" : "items-baseline"
      }`}
    >
      <dt className={isDark ? "text-zinc-500" : "text-stone-500"}>{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}
