import { Bookmark, Clock, Trash2, X, BookOpen } from "lucide-react";
import { useState } from "react";
import type { LibraryState, NovelSummary } from "../types";
import { BookCover } from "./BookCover";

interface ShelfDrawerProps {
  uiTheme: "dark" | "light";
  open: boolean;
  onClose: () => void;
  library: LibraryState;
  onOpenNovel: (slug: string) => void;
  onReadChapter: (slug: string, chapterIndex: number) => void;
  onToggleBookmark: (slug: string) => void;
  onRemoveHistory: (slug: string) => void;
}

export function ShelfDrawer({
  uiTheme,
  open,
  onClose,
  library,
  onOpenNovel,
  onReadChapter,
  onToggleBookmark,
  onRemoveHistory,
}: ShelfDrawerProps) {
  const [tab, setTab] = useState<"history" | "bookmarks">("history");
  const isDark = uiTheme === "dark";

  if (!open) return null;

  const accentText = isDark ? "text-[#FF7D54]" : "text-[#2563EB]";
  const accentBorder = isDark ? "border-[#F06436]" : "border-[#2563EB]";
  const accentBg = isDark
    ? "bg-[#F06436] hover:bg-[#DC5528]"
    : "bg-[#2563EB] hover:bg-[#1D4ED8]";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside
        className={`relative z-10 flex h-full w-full max-w-md flex-col border-l shadow-2xl ${
          isDark
            ? "border-white/10 bg-[#121215] text-zinc-100"
            : "border-slate-200 bg-[#F8FAFC] text-slate-900"
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isDark
              ? "border-white/8 bg-[#17171A]"
              : "border-slate-200 bg-white"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className={`h-5 w-5 ${accentText}`} />
            <h2 className="text-base font-bold">Tủ Truyện Cá Nhân</h2>
          </div>
          <button
            onClick={onClose}
            className={`rounded-lg p-1.5 ${
              isDark
                ? "text-zinc-400 hover:bg-white/8 hover:text-white"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            }`}
            aria-label="Đóng tủ truyện"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={`grid grid-cols-2 border-b px-5 ${
            isDark
              ? "border-white/8 bg-[#17171A]"
              : "border-slate-200 bg-white"
          }`}
        >
          <button
            onClick={() => setTab("history")}
            className={`flex items-center justify-center gap-2 border-b-2 py-3 text-sm font-semibold transition-colors ${
              tab === "history"
                ? `${accentBorder} ${accentText}`
                : isDark
                ? "border-transparent text-zinc-400 hover:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Clock className="h-4 w-4" />
            Lịch sử ({library.history.length})
          </button>
          <button
            onClick={() => setTab("bookmarks")}
            className={`flex items-center justify-center gap-2 border-b-2 py-3 text-sm font-semibold transition-colors ${
              tab === "bookmarks"
                ? `${accentBorder} ${accentText}`
                : isDark
                ? "border-transparent text-zinc-400 hover:text-white"
                : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Bookmark className="h-4 w-4" />
            Đã lưu ({library.bookmarkedNovels.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "history" ? (
            library.history.length === 0 ? (
              <EmptyShelf
                isDark={isDark}
                icon={<Clock className="h-8 w-8 opacity-50" />}
                title="Chưa có lịch sử đọc"
                desc="Chọn một bộ truyện bất kỳ để bắt đầu đọc, tiến độ sẽ được lưu tự động."
              />
            ) : (
              library.history.map((item) => (
                <div
                  key={item.slug}
                  className={`group flex gap-3.5 rounded-xl border p-3 transition ${
                    isDark
                      ? "border-white/8 bg-[#17171A] hover:border-white/15"
                      : "border-slate-200 bg-white shadow-2xs hover:border-blue-200"
                  }`}
                >
                  <button
                    onClick={() => {
                      onClose();
                      onOpenNovel(item.slug);
                    }}
                    className="w-14 shrink-0"
                  >
                    <BookCover novel={item.novel} size="sm" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => {
                        onClose();
                        onOpenNovel(item.slug);
                      }}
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
                      <button
                        onClick={() => {
                          onClose();
                          onReadChapter(item.slug, item.chapterIndex);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-semibold text-white ${accentBg}`}
                      >
                        Đọc tiếp Ch.{item.chapterIndex}
                      </button>
                      <button
                        onClick={() => onRemoveHistory(item.slug)}
                        className="ml-auto rounded p-1 opacity-55 hover:text-red-500 hover:opacity-100"
                        title="Xóa khỏi lịch sử"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )
          ) : library.bookmarkedNovels.length === 0 ? (
            <EmptyShelf
              isDark={isDark}
              icon={<Bookmark className="h-8 w-8 opacity-50" />}
              title="Tủ truyện trống"
              desc="Nhấn biểu tượng lưu truyện để giữ những đầu truyện bạn yêu thích tại đây."
            />
          ) : (
            library.bookmarkedNovels.map((novel: NovelSummary) => (
              <div
                key={novel.slug}
                className={`flex gap-3.5 rounded-xl border p-3 transition ${
                  isDark
                    ? "border-white/8 bg-[#17171A] hover:border-white/15"
                    : "border-slate-200 bg-white shadow-2xs hover:border-blue-200"
                }`}
              >
                <button
                  onClick={() => {
                    onClose();
                    onOpenNovel(novel.slug);
                  }}
                  className="w-14 shrink-0"
                >
                  <BookCover novel={novel} size="sm" />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => {
                      onClose();
                      onOpenNovel(novel.slug);
                    }}
                    className={`text-left text-sm font-bold line-clamp-1 ${
                      isDark
                        ? "text-zinc-100 hover:text-[#FF7D54]"
                        : "text-slate-900 hover:text-[#2563EB]"
                    }`}
                  >
                    {novel.title}
                  </button>
                  <p
                    className={`mt-0.5 text-xs ${
                      isDark ? "text-zinc-400" : "text-slate-500"
                    }`}
                  >
                    {novel.author} ·{" "}
                    {novel.chapterCount.toLocaleString("vi-VN")} chương
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      onClick={() => {
                        onClose();
                        onOpenNovel(novel.slug);
                      }}
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        isDark
                          ? "bg-white/8 text-zinc-200 hover:bg-white/14"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      Mở mục lục
                    </button>
                    <button
                      onClick={() => onToggleBookmark(novel.slug)}
                      className={`ml-auto rounded p-1 ${accentText}`}
                      title="Bỏ lưu"
                    >
                      <Bookmark className="h-4 w-4 fill-current" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}

function EmptyShelf({
  isDark,
  icon,
  title,
  desc,
}: {
  isDark: boolean;
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center ${
        isDark
          ? "border-white/12 bg-white/3"
          : "border-slate-300 bg-white/80"
      }`}
    >
      {icon}
      <p className="mt-3 text-sm font-bold">{title}</p>
      <p
        className={`mt-1 text-xs max-w-xs ${
          isDark ? "text-zinc-400" : "text-slate-500"
        }`}
      >
        {desc}
      </p>
    </div>
  );
}
