import { Bookmark } from "lucide-react";
import type { NovelSummary } from "../types";
import { BookCover } from "./BookCover";

export function NovelCard({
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
  const metaParts: string[] = [
    `${novel.chapterCount.toLocaleString("vi-VN")} ch`,
  ];
  if (readingChapter !== undefined) {
    metaParts.push(`Ch.${readingChapter}`);
  } else if (novel.status === "Hoàn Thành") {
    metaParts.push("Full");
  } else if (novel.language === "zh") {
    metaParts.push("Raw");
  }

  return (
    <article className="group flex flex-col">
      <div
        className={`relative rounded-xl transition-all duration-200 group-hover:-translate-y-0.5 ${
          isDark
            ? "group-hover:shadow-[0_14px_28px_-12px_rgba(0,0,0,0.85)]"
            : "group-hover:shadow-[0_14px_26px_-14px_rgba(28,25,23,0.28)]"
        }`}
      >
        <button
          onClick={onOpen}
          className="block w-full text-left"
          aria-label={`Mở truyện ${novel.title}`}
        >
          <BookCover novel={novel} zoomOnHover />
        </button>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleBookmark();
          }}
          className={`absolute top-2 right-2 rounded-full p-1.5 backdrop-blur-xs transition-all duration-150 active:scale-90 ${
            bookmarked
              ? isDark
                ? "bg-[#EB5E28] text-white shadow-sm"
                : "bg-[#C84316] text-white shadow-sm"
              : "bg-black/45 text-white/90 opacity-0 group-hover:opacity-100 hover:bg-black/70"
          }`}
          title={bookmarked ? "Bỏ khỏi tủ truyện" : "Lưu vào tủ truyện"}
          aria-label={
            bookmarked
              ? `Bỏ ${novel.title} khỏi tủ truyện`
              : `Lưu ${novel.title} vào tủ truyện`
          }
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${bookmarked ? "fill-current" : ""}`}
          />
        </button>
      </div>

      <button
        onClick={onOpen}
        className={`mt-2.5 text-left text-[14px] font-semibold leading-[1.35] line-clamp-2 transition-colors ${
          isDark
            ? "text-zinc-100 group-hover:text-[#FF7D50]"
            : "text-stone-900 group-hover:text-[#C84316]"
        }`}
        title={novel.title}
      >
        {novel.title}
      </button>

      <p
        className={`mt-1 truncate text-[12.5px] ${
          isDark ? "text-zinc-400" : "text-stone-500"
        }`}
        title={novel.author}
      >
        {novel.author}
      </p>

      <p
        className={`mt-0.5 truncate text-[12px] tabular-nums ${
          isDark ? "text-zinc-500" : "text-stone-400"
        }`}
      >
        {metaParts.join(" · ")}
      </p>
    </article>
  );
}

export function NovelListItem({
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
      className={`group flex gap-4 rounded-2xl border p-4 transition-all duration-200 ${
        isDark
          ? "border-white/8 bg-[#16161A] hover:border-white/16"
          : "border-stone-200/85 bg-white hover:border-[#E8BCAA]"
      }`}
    >
      <button onClick={onOpen} className="w-24 shrink-0">
        <BookCover novel={novel} size="sm" zoomOnHover />
      </button>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <button
            onClick={onOpen}
            className={`text-left text-[15px] font-bold line-clamp-1 transition-colors ${
              isDark
                ? "text-zinc-100 hover:text-[#FF7D50]"
                : "text-stone-900 hover:text-[#C84316]"
            }`}
          >
            {novel.title}
          </button>
          <button
            onClick={onToggleBookmark}
            aria-label={
              bookmarked ? `Bỏ lưu ${novel.title}` : `Lưu ${novel.title}`
            }
            className={`shrink-0 rounded-full p-1.5 transition-colors ${
              bookmarked
                ? isDark
                  ? "bg-[#EB5E28]/15 text-[#FF7D50]"
                  : "bg-[#FDF5F2] text-[#C84316]"
                : isDark
                ? "text-zinc-500 hover:bg-white/8 hover:text-zinc-200"
                : "text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            }`}
          >
            <Bookmark
              className={`h-4 w-4 ${bookmarked ? "fill-current" : ""}`}
            />
          </button>
        </div>

        <div
          className={`mt-1 flex flex-wrap items-center gap-1.5 text-xs tabular-nums ${
            isDark ? "text-zinc-400" : "text-stone-500"
          }`}
        >
          <span className={isDark ? "text-zinc-300" : "text-stone-700"}>
            {novel.author}
          </span>
          <span aria-hidden="true">·</span>
          <span>{novel.chapterCount.toLocaleString("vi-VN")} chương</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              novel.status === "Hoàn Thành"
                ? "font-medium text-emerald-600 dark:text-emerald-400"
                : isDark
                ? "font-medium text-[#FF7D50]"
                : "font-medium text-[#C84316]"
            }
          >
            {novel.status}
          </span>
        </div>

        <p
          className={`mt-2 text-xs leading-relaxed line-clamp-2 ${
            isDark ? "text-zinc-400" : "text-stone-600"
          }`}
        >
          {novel.description ||
            "Bấm để xem mục lục và đọc trực tiếp từ kho dữ liệu."}
        </p>

        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <div
            className={`flex flex-wrap items-center gap-1.5 text-[11.5px] ${
              isDark ? "text-zinc-400" : "text-stone-500"
            }`}
          >
            {novel.tags.slice(0, 3).map((t, idx) => (
              <span key={t}>
                {idx > 0 && <span className="mr-1.5 opacity-40">·</span>}
                {t}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpen}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-95 ${
                isDark
                  ? "border-white/12 text-zinc-300 hover:bg-white/8"
                  : "border-stone-200 text-stone-700 hover:bg-stone-50"
              }`}
            >
              Mục lục
            </button>
            <button
              onClick={onRead}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold text-white transition active:scale-95 ${
                isDark
                  ? "bg-[#EB5E28] hover:bg-[#D44E1B]"
                  : "bg-[#C84316] hover:bg-[#AE3710]"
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
