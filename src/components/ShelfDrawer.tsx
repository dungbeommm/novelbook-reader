import { Bookmark, BookOpen, Clock, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const accentText = isDark ? "text-[#FF7D50]" : "text-[#C84316]";
  const accentBorder = isDark ? "border-[#EB5E28]" : "border-[#C84316]";
  const accentBg = isDark
    ? "bg-[#EB5E28] hover:bg-[#D44E1B]"
    : "bg-[#C84316] hover:bg-[#AE3710]";

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Tủ truyện cá nhân">
      <div
        className="animate-fade-in fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside
        className={`animate-drawer-in relative z-10 flex h-full w-full max-w-md flex-col border-l shadow-2xl ${
          isDark
            ? "border-white/10 bg-[#121215] text-zinc-100"
            : "border-stone-200 bg-[#FBFBF9] text-stone-900"
        }`}
      >
        <div
          className={`flex items-center justify-between border-b px-5 py-4 ${
            isDark
              ? "border-white/8 bg-[#17171B]"
              : "border-stone-200/80 bg-white"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className={`h-5 w-5 ${accentText}`} />
            <h2 className="text-base font-bold">Tủ Truyện Cá Nhân</h2>
          </div>
          <button
            onClick={onClose}
            className={`rounded-full p-1.5 transition-colors ${
              isDark
                ? "text-zinc-400 hover:bg-white/8 hover:text-white"
                : "text-stone-500 hover:bg-stone-100 hover:text-stone-900"
            }`}
            aria-label="Đóng tủ truyện"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={`grid grid-cols-2 border-b px-5 ${
            isDark
              ? "border-white/8 bg-[#17171B]"
              : "border-stone-200/80 bg-white"
          }`}
        >
          <button
            onClick={() => setTab("history")}
            className={`flex items-center justify-center gap-2 border-b-2 py-3 text-sm font-semibold transition-colors ${
              tab === "history"
                ? `${accentBorder} ${accentText}`
                : isDark
                ? "border-transparent text-zinc-400 hover:text-white"
                : "border-transparent text-stone-500 hover:text-stone-900"
            }`}
          >
            <Clock className="h-4 w-4" />
            <span className="tabular-nums">Lịch sử ({library.history.length})</span>
          </button>
          <button
            onClick={() => setTab("bookmarks")}
            className={`flex items-center justify-center gap-2 border-b-2 py-3 text-sm font-semibold transition-colors ${
              tab === "bookmarks"
                ? `${accentBorder} ${accentText}`
                : isDark
                ? "border-transparent text-zinc-400 hover:text-white"
                : "border-transparent text-stone-500 hover:text-stone-900"
            }`}
          >
            <Bookmark className="h-4 w-4" />
            <span className="tabular-nums">Đã lưu ({library.bookmarkedNovels.length})</span>
          </button>
        </div>

        <div key={tab} className="animate-fade-in flex-1 overflow-y-auto p-4 space-y-3">
          {tab === "history" ? (
            library.history.length === 0 ? (
              <EmptyShelf
                isDark={isDark}
                icon={<Clock className="h-8 w-8 opacity-45" />}
                title="Chưa có lịch sử đọc"
                desc="Chọn một bộ truyện bất kỳ để bắt đầu đọc, tiến độ sẽ được lưu tự động."
              />
            ) : (
              library.history.map((item) => (
                <div
                  key={item.slug}
                  className={`group flex gap-3.5 rounded-2xl border p-3 transition-all duration-200 ${
                    isDark
                      ? "border-white/8 bg-[#17171B] hover:border-white/15"
                      : "border-stone-200/85 bg-white hover:border-[#E8BCAA]"
                  }`}
                >
                  <button
                    onClick={() => {
                      onClose();
                      onOpenNovel(item.slug);
                    }}
                    className="w-14 shrink-0"
                  >
                    <BookCover novel={item.novel} size="xs" zoomOnHover />
                  </button>
                  <div className="min-w-0 flex-1">
                    <button
                      onClick={() => {
                        onClose();
                        onOpenNovel(item.slug);
                      }}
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
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        onClick={() => {
                          onClose();
                          onReadChapter(item.slug, item.chapterIndex);
                        }}
                        className={`rounded-full px-3.5 py-1 text-xs font-semibold text-white transition active:scale-95 ${accentBg}`}
                      >
                        Đọc tiếp Ch.{item.chapterIndex}
                      </button>
                      <button
                        onClick={() => onRemoveHistory(item.slug)}
                        className="ml-auto rounded-full p-1.5 opacity-55 transition hover:bg-red-500/10 hover:text-red-500 hover:opacity-100"
                        title="Xóa khỏi lịch sử"
                        aria-label={`Xóa ${item.novel.title} khỏi lịch sử`}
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
              icon={<Bookmark className="h-8 w-8 opacity-45" />}
              title="Tủ truyện trống"
              desc="Nhấn nút Thêm vào tủ để lưu những đầu truyện yêu thích tại đây."
            />
          ) : (
            library.bookmarkedNovels.map((novel: NovelSummary) => (
              <div
                key={novel.slug}
                className={`group flex gap-3.5 rounded-2xl border p-3 transition-all duration-200 ${
                  isDark
                    ? "border-white/8 bg-[#17171B] hover:border-white/15"
                    : "border-stone-200/85 bg-white hover:border-[#E8BCAA]"
                }`}
              >
                <button
                  onClick={() => {
                    onClose();
                    onOpenNovel(novel.slug);
                  }}
                  className="w-14 shrink-0"
                >
                  <BookCover novel={novel} size="xs" zoomOnHover />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => {
                      onClose();
                      onOpenNovel(novel.slug);
                    }}
                    className={`text-left text-sm font-bold line-clamp-1 transition-colors ${
                      isDark
                        ? "text-zinc-100 hover:text-[#FF7D50]"
                        : "text-stone-900 hover:text-[#C84316]"
                    }`}
                  >
                    {novel.title}
                  </button>
                  <p
                    className={`mt-0.5 text-xs tabular-nums ${
                      isDark ? "text-zinc-400" : "text-stone-500"
                    }`}
                  >
                    {novel.author} · {novel.chapterCount.toLocaleString("vi-VN")} chương
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      onClick={() => {
                        onClose();
                        onOpenNovel(novel.slug);
                      }}
                      className={`rounded-full px-3.5 py-1 text-xs font-semibold transition active:scale-95 ${
                        isDark
                          ? "bg-white/8 text-zinc-200 hover:bg-white/14"
                          : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                      }`}
                    >
                      Mở mục lục
                    </button>
                    <button
                      onClick={() => onToggleBookmark(novel.slug)}
                      className={`ml-auto rounded-full p-1.5 transition hover:bg-black/5 ${accentText}`}
                      title="Bỏ lưu"
                      aria-label={`Bỏ lưu ${novel.title}`}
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
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center ${
        isDark
          ? "border-white/12 bg-white/3"
          : "border-stone-300 bg-white/80"
      }`}
    >
      {icon}
      <p className="mt-3 text-sm font-bold">{title}</p>
      <p
        className={`mt-1 max-w-xs text-xs ${
          isDark ? "text-zinc-400" : "text-stone-500"
        }`}
      >
        {desc}
      </p>
    </div>
  );
}
