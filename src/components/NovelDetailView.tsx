import {
  ArrowDownUp,
  ArrowLeft,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Flame,
  Layers,
  ListOrdered,
  Moon,
  Rocket,
  Search,
  Sparkles,
  Sun,
  User,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { fetchNovelDetail, getCoverUrl } from "../api";
import type { LibraryState, NovelDetail } from "../types";
import { BookCover } from "./BookCover";

interface NovelDetailViewProps {
  uiTheme: "dark" | "light";
  onToggleUiTheme: () => void;
  slug: string;
  library: LibraryState;
  onBack: () => void;
  onFilterTag: (tag: string) => void;
  onSearchAuthor: (author: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
}

const CHUNK_SIZE = 100;

function formatDateTime(iso: string | null): string {
  if (!iso) return "Mới cập nhật";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Mới cập nhật";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const mo = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${hh}:${mm} ${dd}/${mo}/${yyyy}`;
}

export function NovelDetailView({
  uiTheme,
  onToggleUiTheme,
  slug,
  library,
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
  const [jumpInput, setJumpInput] = useState("");
  const [reverseOrder, setReverseOrder] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [expandDesc, setExpandDesc] = useState(false);
  const [showAllTags, setShowAllTags] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setChapterSearch("");
    setChunkIndex(0);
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

  const historyEntry = library.history.find((h) => h.slug === slug);
  const isBookmarked = library.bookmarks.includes(slug);

  const filteredChapters = useMemo(() => {
    if (!novel) return [];
    let list = novel.chapters;
    if (chapterSearch.trim()) {
      const q = chapterSearch.trim().toLowerCase();
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) || String(c.index).includes(q)
      );
    }
    if (reverseOrder) {
      return [...list].reverse();
    }
    return list;
  }, [novel, chapterSearch, reverseOrder]);

  const totalChunks = Math.max(
    1,
    Math.ceil(filteredChapters.length / CHUNK_SIZE)
  );
  const safeChunk = Math.min(chunkIndex, totalChunks - 1);
  const visibleChapters = filteredChapters.slice(
    safeChunk * CHUNK_SIZE,
    (safeChunk + 1) * CHUNK_SIZE
  );

  const chunkLabels = useMemo(() => {
    return Array.from({ length: totalChunks }).map((_, idx) => {
      const startItem = filteredChapters[idx * CHUNK_SIZE];
      const endItem =
        filteredChapters[
          Math.min((idx + 1) * CHUNK_SIZE - 1, filteredChapters.length - 1)
        ];
      return startItem && endItem
        ? `${startItem.index}–${endItem.index}`
        : `${idx * CHUNK_SIZE + 1}`;
    });
  }, [filteredChapters, totalChunks]);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    if (!novel) return;
    const num = parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(num)) return;
    const found = novel.chapters.find((c) => c.index === num);
    if (found) {
      onReadChapter(novel.slug, found.index);
    } else if (num >= 1 && num <= novel.chapters.length) {
      onReadChapter(novel.slug, novel.chapters[num - 1].index);
    }
  };

  if (loading) {
    return (
      <div
        className={`min-h-screen px-4 py-8 ${
          isDark ? "bg-[#0F0F11]" : "bg-[#F8FAFC]"
        }`}
      >
        <div className="mx-auto max-w-5xl animate-pulse space-y-6">
          <div
            className={`h-4 w-56 rounded ${
              isDark ? "bg-white/10" : "bg-slate-200"
            }`}
          />
          <div className="flex flex-col gap-7 md:flex-row">
            <div
              className={`aspect-[2/3] w-52 shrink-0 rounded-2xl ${
                isDark ? "bg-white/10" : "bg-slate-200"
              }`}
            />
            <div className="flex-1 space-y-4">
              <div
                className={`h-9 w-2/3 rounded-lg ${
                  isDark ? "bg-white/10" : "bg-slate-200"
                }`}
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className={`h-16 rounded-xl border ${
                      isDark
                        ? "border-white/8 bg-[#17171A]"
                        : "border-slate-200 bg-white"
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !novel) {
    return (
      <div
        className={`min-h-screen px-4 py-14 text-center ${
          isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#F8FAFC] text-slate-900"
        }`}
      >
        <p className="text-base font-semibold text-red-500">
          {error || "Không tìm thấy truyện"}
        </p>
        <button
          onClick={onBack}
          className={`mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-white ${
            isDark ? "bg-[#F06436]" : "bg-[#2563EB]"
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

  const primaryTag =
    novel.tags[0] || (novel.language === "zh" ? "Raw Trung" : "Tiếng Việt");
  const extraTagsCount = Math.max(0, novel.tags.length - 1);
  const isHot = novel.chapterCount >= 500 || novel.status === "Hoàn Thành";
  const isCompleted = novel.status === "Hoàn Thành";
  const progressPct =
    historyEntry && novel.chapterCount > 0
      ? Math.min(
          100,
          Math.round((historyEntry.chapterIndex / novel.chapterCount) * 100)
        )
      : 0;

  const accentBg = isDark
    ? "bg-[#F06436] hover:bg-[#DC5528] shadow-orange-600/20"
    : "bg-gradient-to-r from-[#2563EB] to-[#4F46E5] hover:brightness-110 shadow-blue-600/20";
  const accentText = isDark ? "text-[#FF7D54]" : "text-[#2563EB]";
  const accentBar = isDark ? "bg-[#F06436]" : "bg-[#2563EB]";

  return (
    <div
      className={`relative min-h-screen overflow-x-hidden pb-16 transition-colors duration-200 ${
        isDark ? "bg-[#0F0F11] text-zinc-100" : "bg-[#F8FAFC] text-slate-900"
      }`}
    >
      {/* Subtle atmospheric cover wash at top */}
      {novel.hasCover && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-96 overflow-hidden">
          <img
            src={getCoverUrl(novel.slug)}
            alt=""
            aria-hidden="true"
            className={`h-full w-full scale-125 object-cover blur-3xl ${
              isDark ? "opacity-[0.14]" : "opacity-[0.09]"
            }`}
          />
          <div
            className={`absolute inset-0 bg-gradient-to-b from-transparent ${
              isDark
                ? "via-[#0F0F11]/75 to-[#0F0F11]"
                : "via-[#F8FAFC]/70 to-[#F8FAFC]"
            }`}
          />
        </div>
      )}

      {/* Top Bar */}
      <header
        className={`sticky top-0 z-20 border-b backdrop-blur-md ${
          isDark
            ? "border-white/8 bg-[#121215]/90"
            : "border-slate-200/80 bg-white/88"
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-2.5 sm:px-6">
          <button
            onClick={onBack}
            className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-semibold transition ${
              isDark
                ? "text-zinc-300 hover:bg-white/8 hover:text-white"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kho truyện</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={onToggleUiTheme}
              className={`rounded-full border p-2 transition ${
                isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
              }`}
              title={isDark ? "Chế độ sáng" : "Chế độ tối"}
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              onClick={() => onToggleBookmark(novel.slug)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isBookmarked
                  ? isDark
                    ? "border-[#F06436]/50 bg-[#F06436]/15 text-[#FF7D54]"
                    : "border-blue-200 bg-blue-50 text-[#2563EB]"
                  : isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:bg-white/10"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${isBookmarked ? "fill-current" : ""}`}
              />
              {isBookmarked ? "Đã lưu" : "Lưu truyện"}
            </button>

            <a
              href={novel.hfUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                isDark
                  ? "border-white/10 bg-[#1B1B1F] text-zinc-300 hover:text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:text-[#2563EB]"
              }`}
            >
              <span>Bucket</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:py-10">
        {/* Breadcrumb */}
        <nav
          className={`flex flex-wrap items-center gap-1.5 text-xs ${
            isDark ? "text-zinc-400" : "text-slate-500"
          }`}
        >
          <button
            onClick={onBack}
            className={`font-medium transition-colors ${
              isDark ? "hover:text-[#FF7D54]" : "hover:text-[#2563EB]"
            }`}
          >
            Trang chủ
          </button>
          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
          <button
            onClick={() =>
              novel.tags[0] ? onFilterTag(novel.tags[0]) : onBack()
            }
            className={`font-medium transition-colors ${
              isDark ? "hover:text-[#FF7D54]" : "hover:text-[#2563EB]"
            }`}
          >
            {primaryTag}
          </button>
          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
          <span
            className={`font-semibold line-clamp-1 ${
              isDark ? "text-zinc-100" : "text-slate-800"
            }`}
          >
            {novel.title}
          </span>
        </nav>

        {/* Hero Section */}
        <section className="grid grid-cols-1 items-start gap-8 md:grid-cols-[280px_minmax(0,1fr)] lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10">
          {/* Left Cover */}
          <div className="mx-auto w-full max-w-[280px] shrink-0 sm:max-w-[300px] md:mx-0 lg:max-w-[320px]">
            <div className="group relative">
              <BookCover
                novel={novel}
                size="lg"
                className="rounded-lg"
              />
              <div className="pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                <BookOpen
                  className={`h-3 w-3 ${
                    isDark ? "text-[#FF7D54]" : "text-blue-300"
                  }`}
                />
                <span>{novel.chapterCount.toLocaleString("vi-VN")} ch</span>
              </div>
            </div>

            <div className="mt-3.5 space-y-2 text-center">
              <p
                className={`text-xs font-medium ${
                  isDark ? "text-zinc-400" : "text-slate-500"
                }`}
              >
                {novel.hasCover ? "Ảnh bìa gốc (cover.png)" : "Bìa sách tự động"}
              </p>

              {historyEntry && (
                <div
                  className={`rounded-xl border px-3 py-2 ${
                    isDark
                      ? "border-white/10 bg-[#17171A]"
                      : "border-blue-100 bg-white shadow-2xs"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between text-[11px] font-semibold ${accentText}`}
                  >
                    <span>Đọc tới Ch.{historyEntry.chapterIndex}</span>
                    <span>{progressPct}%</span>
                  </div>
                  <div
                    className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${
                      isDark ? "bg-white/10" : "bg-slate-100"
                    }`}
                  >
                    <div
                      className={`h-full rounded-full ${accentBar}`}
                      style={{ width: `${Math.max(4, progressPct)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Info */}
          <div className="w-full min-w-0 flex-1">
            <h1 className="text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-[44px]">
              {novel.title}
            </h1>

            <p
              className={`mt-1 text-sm italic ${
                isDark ? "text-zinc-400" : "text-slate-500"
              }`}
            >
              {novel.folder !== novel.title
                ? novel.folder
                : `Tác giả: ${novel.author}`}
            </p>

            {/* HOT + Tags */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {isHot && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#FF5B37] to-[#FF7E47] px-3 py-1 text-xs font-bold tracking-wide text-white shadow-xs">
                  <Flame className="h-3.5 w-3.5 fill-current" />
                  HOT
                </span>
              )}
              {(showAllTags ? novel.tags : novel.tags.slice(0, 4)).map((t) => (
                <button
                  key={t}
                  onClick={() => onFilterTag(t)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                    isDark
                      ? "border-white/10 bg-white/6 text-zinc-300 hover:border-[#F06436]/50 hover:text-[#FF7D54]"
                      : "border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-[#2563EB]"
                  }`}
                >
                  #{t}
                </button>
              ))}
              {novel.tags.length > 4 && (
                <button
                  onClick={() => setShowAllTags((v) => !v)}
                  className={`text-xs font-semibold hover:underline ${accentText}`}
                >
                  {showAllTags ? "Thu gọn" : `+${novel.tags.length - 4}`}
                </button>
              )}
            </div>

            {/* 6-Card Metadata Grid */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <MetaTile
                isDark={isDark}
                icon={<User className="h-3.5 w-3.5 text-blue-400" />}
                label="Tác giả"
              >
                <button
                  onClick={() => onSearchAuthor(novel.author)}
                  className={`mt-1 block max-w-full truncate text-left text-sm font-bold ${
                    isDark
                      ? "text-zinc-100 hover:text-[#FF7D54]"
                      : "text-slate-900 hover:text-[#2563EB]"
                  }`}
                  title={novel.author}
                >
                  {novel.author}
                </button>
              </MetaTile>

              <MetaTile
                isDark={isDark}
                icon={<FileText className="h-3.5 w-3.5 text-indigo-400" />}
                label="Số chương"
              >
                <p className="mt-1 text-sm font-bold">
                  {novel.chapterCount.toLocaleString("vi-VN")}
                </p>
              </MetaTile>

              <MetaTile
                isDark={isDark}
                icon={<Clock className="h-3.5 w-3.5 text-amber-400" />}
                label="Cập nhật"
              >
                <p className="mt-1 text-sm font-bold">
                  {formatDateTime(novel.updatedAt)}
                </p>
              </MetaTile>

              <MetaTile
                isDark={isDark}
                icon={
                  <CheckCircle2
                    className={`h-3.5 w-3.5 ${
                      isCompleted ? "text-emerald-400" : "text-blue-400"
                    }`}
                  />
                }
                label="Trạng thái"
              >
                <p
                  className={`mt-1 text-sm font-bold ${
                    isCompleted ? "text-emerald-500" : accentText
                  }`}
                >
                  {novel.status}
                </p>
              </MetaTile>

              <MetaTile
                isDark={isDark}
                icon={<Layers className="h-3.5 w-3.5 text-violet-400" />}
                label="Thể loại"
              >
                <div className="mt-1 flex items-center gap-1.5">
                  <button
                    onClick={() =>
                      novel.tags[0] ? onFilterTag(novel.tags[0]) : onBack()
                    }
                    className={`truncate text-sm font-semibold hover:underline ${accentText}`}
                    title={novel.tags.join(", ") || primaryTag}
                  >
                    {primaryTag}
                  </button>
                  {extraTagsCount > 0 && (
                    <button
                      onClick={() => setShowAllTags((v) => !v)}
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                        isDark
                          ? "bg-white/8 text-zinc-300"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      +{extraTagsCount}
                    </button>
                  )}
                </div>
              </MetaTile>

              <MetaTile
                isDark={isDark}
                icon={<Rocket className="h-3.5 w-3.5 text-purple-400" />}
                label="Phiên bản"
              >
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md bg-[#7C3AED] px-2 py-0.5 text-[11px] font-bold text-white">
                    {novel.sourceType === "info-json" ? "InfoJSON" : "Bucket"}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      novel.language === "vi"
                        ? isDark
                          ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                          : "border border-emerald-200 bg-emerald-50 text-emerald-700"
                        : isDark
                        ? "border border-amber-500/30 bg-amber-500/15 text-amber-300"
                        : "border border-amber-200 bg-amber-50 text-amber-700"
                    }`}
                  >
                    {novel.language === "vi" ? "Tiếng Việt" : "Raw Trung"}
                  </span>
                </div>
              </MetaTile>
            </div>

            {/* Primary CTA Button Row */}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {novel.chapters.length > 0 && (
                <button
                  onClick={() => onReadChapter(novel.slug, startChapterIndex)}
                  className={`inline-flex min-w-[230px] items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white shadow-md transition ${accentBg}`}
                >
                  <BookOpen className="h-4 w-4" />
                  <span>
                    {historyEntry
                      ? `Đọc tiếp (Chương ${historyEntry.chapterIndex})`
                      : "Bắt đầu đọc"}
                  </span>
                </button>
              )}

              {historyEntry &&
                historyEntry.chapterIndex !== firstChapterIndex && (
                  <button
                    onClick={() => onReadChapter(novel.slug, firstChapterIndex)}
                    className={`inline-flex items-center gap-2 rounded-full border px-5 py-3 text-sm font-semibold transition ${
                      isDark
                        ? "border-white/12 bg-white/5 text-zinc-200 hover:bg-white/10"
                        : "border-slate-200 bg-white text-slate-700 shadow-2xs hover:bg-slate-50"
                    }`}
                  >
                    Đọc từ đầu
                  </button>
                )}

              {latestChapter && latestChapter.index !== firstChapterIndex && (
                <button
                  onClick={() => onReadChapter(novel.slug, latestChapter.index)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-3 text-xs font-semibold transition ${
                    isDark
                      ? "border-white/12 bg-white/5 text-zinc-300 hover:border-[#F06436]/50 hover:text-[#FF7D54]"
                      : "border-slate-200 bg-white text-slate-600 shadow-2xs hover:border-blue-200 hover:text-[#2563EB]"
                  }`}
                  title={latestChapter.title}
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span>Chương mới nhất ({latestChapter.index})</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Giới thiệu truyện */}
        <section
          className={`rounded-2xl border p-5 sm:p-6 ${
            isDark
              ? "border-white/8 bg-[#17171A]"
              : "border-slate-200 bg-white shadow-2xs"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className={`h-5 w-1 rounded-full ${accentBar}`} />
            <h2 className="text-base font-bold">Giới thiệu truyện</h2>
          </div>

          {novel.description ? (
            <div className="mt-3.5">
              <p
                className={`whitespace-pre-line text-[15px] leading-7 ${
                  isDark ? "text-zinc-300" : "text-slate-600"
                } ${expandDesc ? "" : "line-clamp-6"}`}
              >
                {novel.description}
              </p>
              {novel.description.length > 320 && (
                <button
                  onClick={() => setExpandDesc((v) => !v)}
                  className={`mt-2 text-xs font-semibold hover:underline ${accentText}`}
                >
                  {expandDesc ? "Thu gọn" : "Xem thêm"}
                </button>
              )}
            </div>
          ) : (
            <p
              className={`mt-3 text-sm italic ${
                isDark ? "text-zinc-500" : "text-slate-400"
              }`}
            >
              Truyện chưa có phần tóm tắt trong info.json. Bạn có thể chọn chương
              bên dưới để đọc trực tiếp.
            </p>
          )}
        </section>

        {/* Danh sách chương */}
        <section
          className={`rounded-2xl border p-5 sm:p-6 ${
            isDark
              ? "border-white/8 bg-[#17171A]"
              : "border-slate-200 bg-white shadow-2xs"
          }`}
        >
          <div
            className={`flex flex-col gap-3 border-b pb-4 sm:flex-row sm:items-center sm:justify-between ${
              isDark ? "border-white/8" : "border-slate-100"
            }`}
          >
            <div className="flex items-center gap-2.5">
              <span className={`h-5 w-1 rounded-full ${accentBar}`} />
              <ListOrdered className={`h-4 w-4 ${accentText}`} />
              <h2 className="text-base font-bold">
                Danh sách chương (
                {novel.chapters.length.toLocaleString("vi-VN")})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${
                    isDark ? "text-zinc-500" : "text-slate-400"
                  }`}
                />
                <input
                  type="text"
                  value={chapterSearch}
                  onChange={(e) => {
                    setChapterSearch(e.target.value);
                    setChunkIndex(0);
                  }}
                  placeholder="Tìm tên chương..."
                  className={`w-44 rounded-xl border py-1.5 pl-8 pr-3 text-xs focus:outline-none sm:w-52 ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-100 placeholder:text-zinc-500 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-800 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white"
                  }`}
                />
              </div>

              <form onSubmit={handleJump} className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder="Số ch."
                  className={`w-20 rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-100 focus:border-[#F06436]"
                      : "border-slate-200 bg-slate-50 text-slate-800 focus:border-[#2563EB] focus:bg-white"
                  }`}
                />
                <button
                  type="submit"
                  className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                    isDark
                      ? "border-white/10 bg-[#101012] text-zinc-200 hover:bg-white/8"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Tới
                </button>
              </form>

              <button
                onClick={() => {
                  setReverseOrder((v) => !v);
                  setChunkIndex(0);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  isDark
                    ? "border-white/10 bg-[#101012] text-zinc-200 hover:bg-white/8"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                {reverseOrder ? "Mới nhất" : "Từ đầu"}
              </button>
            </div>
          </div>

          {totalChunks > 1 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {totalChunks > 10 ? (
                <>
                  <button
                    disabled={safeChunk <= 0}
                    onClick={() => setChunkIndex(Math.max(0, safeChunk - 1))}
                    className={`rounded-lg border p-1.5 disabled:opacity-35 ${
                      isDark
                        ? "border-white/10 bg-[#101012] text-zinc-300"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <select
                    value={safeChunk}
                    onChange={(e) => setChunkIndex(Number(e.target.value))}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold focus:outline-none ${
                      isDark
                        ? "border-white/10 bg-[#101012] text-zinc-200"
                        : "border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    {chunkLabels.map((lbl, idx) => (
                      <option key={idx} value={idx}>
                        Chương {lbl}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={safeChunk >= totalChunks - 1}
                    onClick={() =>
                      setChunkIndex(Math.min(totalChunks - 1, safeChunk + 1))
                    }
                    className={`rounded-lg border p-1.5 disabled:opacity-35 ${
                      isDark
                        ? "border-white/10 bg-[#101012] text-zinc-300"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>

                  <div className="flex flex-wrap gap-1.5 ml-1">
                    {chunkLabels.map((lbl, idx) => {
                      const isEdge = idx === 0 || idx === totalChunks - 1;
                      const isNear = Math.abs(idx - safeChunk) <= 2;
                      if (!isEdge && !isNear) return null;
                      return (
                        <button
                          key={idx}
                          onClick={() => setChunkIndex(idx)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            safeChunk === idx
                              ? `${accentBar} text-white`
                              : isDark
                              ? "bg-white/6 text-zinc-400 hover:bg-white/12 hover:text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                chunkLabels.map((lbl, idx) => (
                  <button
                    key={idx}
                    onClick={() => setChunkIndex(idx)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      safeChunk === idx
                        ? `${accentBar} text-white`
                        : isDark
                        ? "bg-white/6 text-zinc-400 hover:bg-white/12 hover:text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                ))
              )}
            </div>
          )}

          {visibleChapters.length === 0 ? (
            <p
              className={`py-10 text-center text-sm ${
                isDark ? "text-zinc-500" : "text-slate-400"
              }`}
            >
              Không tìm thấy chương khớp với từ khóa.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-1.5 md:grid-cols-2 lg:grid-cols-3">
              {visibleChapters.map((ch) => {
                const isCurrent = historyEntry?.chapterIndex === ch.index;
                return (
                  <button
                    key={`${ch.index}-${ch.file}`}
                    onClick={() => onReadChapter(novel.slug, ch.index)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition ${
                      isCurrent
                        ? isDark
                          ? "border-[#F06436]/40 bg-[#F06436]/15 font-semibold text-[#FF7D54]"
                          : "border-blue-200 bg-blue-50 font-semibold text-[#2563EB]"
                        : isDark
                        ? "border-transparent bg-white/4 text-zinc-300 hover:border-white/10 hover:bg-white/8 hover:text-white"
                        : "border-transparent bg-slate-50/80 text-slate-700 hover:border-slate-200 hover:bg-slate-100/80 hover:text-slate-900"
                    }`}
                  >
                    <span className="line-clamp-1">
                      <span
                        className={`mr-2 font-mono-code text-xs ${
                          isDark ? "text-zinc-500" : "text-slate-400"
                        }`}
                      >
                        {String(ch.index).padStart(3, "0")}
                      </span>
                      {ch.title}
                    </span>
                    {isCurrent && (
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] text-white ${accentBar}`}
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
      </main>
    </div>
  );
}

function MetaTile({
  isDark,
  icon,
  label,
  children,
}: {
  isDark: boolean;
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 transition ${
        isDark
          ? "border-white/8 bg-[#17171A] hover:border-white/15"
          : "border-slate-200/90 bg-white shadow-2xs hover:border-blue-200 hover:shadow-xs"
      }`}
    >
      <div
        className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${
          isDark ? "text-zinc-400" : "text-slate-400"
        }`}
      >
        {icon}
        <span>{label}</span>
      </div>
      {children}
    </div>
  );
}
