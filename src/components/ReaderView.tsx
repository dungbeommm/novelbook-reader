import {
  AlignJustify,
  AlignLeft,
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  List,
  Minus,
  Plus,
  Search,
  Settings2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchChapter, fetchNovelDetail, prefetchChapter } from "../api";
import type {
  ChapterContentResponse,
  NovelDetail,
  ReaderFont,
  ReaderSettings,
  ReaderTheme,
  ReaderWidth,
} from "../types";
import {
  computeChapterChunkLabels,
  formatChapterLabel,
} from "../utils/format";

interface ReaderViewProps {
  slug: string;
  chapterIndex: number;
  settings: ReaderSettings;
  bookmarked: boolean;
  onUpdateSettings: (next: Partial<ReaderSettings>) => void;
  onToggleBookmark: () => void;
  onSaveProgress: (payload: {
    slug: string;
    chapterIndex: number;
    chapterTitle: string;
    scrollRatio: number;
  }) => void;
  onNavigateChapter: (index: number) => void;
  onBackToDetail: () => void;
}

const THEME_STYLES: Record<
  ReaderTheme,
  {
    label: string;
    bg: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    swatch: string;
    accent: string;
  }
> = {
  white: {
    label: "Giấy Trắng",
    bg: "#FBFBF9",
    surface: "#F3F2EE",
    text: "#1C1917",
    muted: "#78716C",
    border: "#E7E5E4",
    swatch: "#FFFFFF",
    accent: "#C84316",
  },
  sepia: {
    label: "Giấy Ngà",
    bg: "#F4ECD8",
    surface: "#ECE1C6",
    text: "#3A2D1E",
    muted: "#7B6851",
    border: "#DED0B2",
    swatch: "#F4ECD8",
    accent: "#A83817",
  },
  sage: {
    label: "Xanh Dịu Mắt",
    bg: "#E6EFE6",
    surface: "#DAE6DA",
    text: "#1E2B22",
    muted: "#586E5D",
    border: "#C9DAC9",
    swatch: "#E6EFE6",
    accent: "#2D6A4F",
  },
  night: {
    label: "Ban Đêm",
    bg: "#121215",
    surface: "#1B1B20",
    text: "#D6D3CD",
    muted: "#8C8982",
    border: "#2A2A32",
    swatch: "#18181C",
    accent: "#EB5E28",
  },
};

const FONT_CLASS: Record<ReaderFont, string> = {
  lora: "font-serif-lora",
  newsreader: "font-serif-news",
  sans: "font-sans-vn",
  mono: "font-mono-code",
};

const WIDTH_CLASS: Record<ReaderWidth, string> = {
  narrow: "max-w-xl",
  medium: "max-w-3xl",
  wide: "max-w-5xl",
};

const SPACING_CLASS = {
  compact: "space-y-2.5",
  normal: "space-y-4",
  relaxed: "space-y-6",
};

const TOC_CHUNK_SIZE = 50;

export function ReaderView({
  slug,
  chapterIndex,
  settings,
  bookmarked,
  onUpdateSettings,
  onToggleBookmark,
  onSaveProgress,
  onNavigateChapter,
  onBackToDetail,
}: ReaderViewProps) {
  const [data, setData] = useState<ChapterContentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [tocDetail, setTocDetail] = useState<NovelDetail | null>(null);
  const [tocSearch, setTocSearch] = useState("");
  const [tocChunkIndex, setTocChunkIndex] = useState(0);
  const [canScrollTocChunksLeft, setCanScrollTocChunksLeft] = useState(false);
  const [canScrollTocChunksRight, setCanScrollTocChunksRight] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);

  const progressTimerRef = useRef<number | null>(null);
  const tocChunkStripRef = useRef<HTMLDivElement | null>(null);
  const tocActiveChunkRef = useRef<HTMLButtonElement | null>(null);
  const theme = THEME_STYLES[settings.theme] || THEME_STYLES.sepia;
  const spacingKey = settings.paragraphSpacing || "normal";

  const updateTocChunkScrollState = () => {
    const el = tocChunkStripRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollTocChunksLeft(scrollLeft > 4);
    setCanScrollTocChunksRight(scrollLeft + clientWidth < scrollWidth - 4);
  };

  const scrollTocChunksBy = (direction: -1 | 1) => {
    const el = tocChunkStripRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    window.scrollTo({ top: 0 });
    setScrollPct(0);

    fetchChapter(slug, chapterIndex)
      .then((res) => {
        if (!active) return;
        setData(res);
        onSaveProgress({
          slug,
          chapterIndex: res.chapter.index,
          chapterTitle: res.chapter.title,
          scrollRatio: 0,
        });
        if (res.chapter.nextIndex !== null) {
          prefetchChapter(slug, res.chapter.nextIndex);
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
  }, [slug, chapterIndex]);

  useEffect(() => {
    if (!showToc) return;
    if (tocDetail && tocDetail.slug === slug) return;
    fetchNovelDetail(slug)
      .then(setTocDetail)
      .catch(() => {});
  }, [showToc, slug, tocDetail]);

  useEffect(() => {
    const handleScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      const ratio =
        docHeight > 0
          ? Math.min(1, Math.max(0, window.scrollY / docHeight))
          : 0;
      setScrollPct(Math.round(ratio * 100));

      if (data) {
        if (progressTimerRef.current) {
          window.clearTimeout(progressTimerRef.current);
        }
        progressTimerRef.current = window.setTimeout(() => {
          onSaveProgress({
            slug,
            chapterIndex: data.chapter.index,
            chapterTitle: data.chapter.title,
            scrollRatio: ratio,
          });
        }, 900);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (progressTimerRef.current) {
        window.clearTimeout(progressTimerRef.current);
      }
    };
  }, [data, slug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (
        e.key === "ArrowLeft" &&
        data?.chapter.prevIndex !== null &&
        data?.chapter.prevIndex !== undefined
      ) {
        onNavigateChapter(data.chapter.prevIndex);
      } else if (
        e.key === "ArrowRight" &&
        data?.chapter.nextIndex !== null &&
        data?.chapter.nextIndex !== undefined
      ) {
        onNavigateChapter(data.chapter.nextIndex);
      } else if (e.key.toLowerCase() === "m") {
        setShowToc((v) => !v);
        setShowSettings(false);
      } else if (e.key.toLowerCase() === "s") {
        setShowSettings((v) => !v);
        setShowToc(false);
      } else if (e.key.toLowerCase() === "f") {
        setZenMode((v) => !v);
      } else if (e.key === "Escape") {
        setShowSettings(false);
        setShowToc(false);
        setZenMode(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [data]);

  const filteredTocChapters = useMemo(() => {
    if (!tocDetail) return [];
    if (!tocSearch.trim()) return tocDetail.chapters;
    const q = tocSearch.trim().toLowerCase();
    return tocDetail.chapters.filter(
      (c) => c.title.toLowerCase().includes(q) || String(c.index).includes(q)
    );
  }, [tocDetail, tocSearch]);

  const tocChunkLabels = useMemo(
    () => computeChapterChunkLabels(filteredTocChapters, TOC_CHUNK_SIZE),
    [filteredTocChapters]
  );

  const totalTocChunks = tocChunkLabels.length;
  const safeTocChunk = Math.max(0, Math.min(tocChunkIndex, totalTocChunks - 1));
  const visibleTocChapters = filteredTocChapters.slice(
    safeTocChunk * TOC_CHUNK_SIZE,
    (safeTocChunk + 1) * TOC_CHUNK_SIZE
  );

  useEffect(() => {
    if (!showToc || !tocDetail || tocSearch.trim()) return;
    const pos = tocDetail.chapters.findIndex((c) => c.index === chapterIndex);
    if (pos >= 0) {
      setTocChunkIndex(Math.floor(pos / TOC_CHUNK_SIZE));
    }
  }, [showToc, tocDetail, chapterIndex, tocSearch]);

  useEffect(() => {
    if (!showToc) return;
    const el = tocChunkStripRef.current;
    const ro =
      typeof ResizeObserver !== "undefined" && el
        ? new ResizeObserver(updateTocChunkScrollState)
        : null;
    if (el && ro) ro.observe(el);
    const timer = window.setTimeout(() => {
      tocActiveChunkRef.current?.scrollIntoView({
        behavior: "smooth",
        inline: "nearest",
        block: "nearest",
      });
      updateTocChunkScrollState();
    }, 60);
    window.addEventListener("resize", updateTocChunkScrollState);
    return () => {
      window.clearTimeout(timer);
      ro?.disconnect();
      window.removeEventListener("resize", updateTocChunkScrollState);
    };
  }, [showToc, tocChunkLabels.length, safeTocChunk]);

  const readingMinutes = data
    ? Math.max(1, Math.round(data.chapter.wordCount / 260))
    : 1;

  const bookPct = data
    ? Math.min(
        100,
        Math.round((data.chapter.position / data.novel.chapterCount) * 100)
      )
    : 0;

  return (
    <div
      className="min-h-screen transition-colors duration-200 pb-20 sm:pb-12"
      style={{ backgroundColor: theme.bg, color: theme.text }}
    >
      {/* Top 2px compositor-only scroll progress bar */}
      <div className="fixed top-0 left-0 right-0 z-50 h-0.5 bg-transparent">
        <div
          className="h-full w-full origin-left transition-transform duration-150"
          style={{
            transform: `scaleX(${scrollPct / 100})`,
            backgroundColor: theme.accent,
          }}
        />
      </div>

      {/* Floating Zen Exit Button */}
      {zenMode && (
        <button
          onClick={() => setZenMode(false)}
          className="fixed right-4 top-4 z-40 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur-md transition hover:opacity-100 opacity-70"
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
            color: theme.text,
          }}
          title="Thoát chế độ tập trung (Phím F)"
        >
          <Eye className="h-3.5 w-3.5" />
          Hiện thanh công cụ
        </button>
      )}

      {/* Sticky Top Reader Bar */}
      {!zenMode && (
        <header
          className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors"
          style={{
            backgroundColor: `${theme.bg}E6`,
            borderColor: theme.border,
          }}
        >
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                onClick={onBackToDetail}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold hover:opacity-80"
                style={{ backgroundColor: theme.surface }}
                title="Về trang chi tiết truyện"
              >
                <ArrowLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Chi tiết</span>
              </button>

              <div className="min-w-0">
                <p className="truncate text-xs font-bold">
                  {data?.novel.title || "Đang tải..."}
                </p>
                <p
                  className="truncate text-[11px]"
                  style={{ color: theme.muted }}
                >
                  {data
                    ? `Chương ${data.chapter.position}/${data.novel.chapterCount} (${bookPct}%) · ${data.chapter.title}`
                    : `Chương ${chapterIndex}`}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                onClick={() => {
                  setZenMode(true);
                  setShowSettings(false);
                  setShowToc(false);
                }}
                className="hidden rounded-xl p-1.5 sm:inline-flex"
                style={{ backgroundColor: theme.surface }}
                title="Chế độ đọc tập trung (Phím F)"
              >
                <EyeOff className="h-4 w-4" />
              </button>

              <button
                onClick={() => {
                  setShowToc((v) => !v);
                  setShowSettings(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                style={{ backgroundColor: theme.surface }}
                title="Mục lục (Phím M)"
              >
                <List className="h-4 w-4" />
                <span className="hidden sm:inline">Mục lục</span>
              </button>

              <button
                onClick={onToggleBookmark}
                className="rounded-xl p-1.5"
                style={{
                  backgroundColor: theme.surface,
                  color: bookmarked ? theme.accent : theme.text,
                }}
                title={bookmarked ? "Đã lưu vào tủ" : "Lưu truyện"}
              >
                <Bookmark
                  className={`h-4 w-4 ${bookmarked ? "fill-current" : ""}`}
                />
              </button>

              <button
                onClick={() => {
                  setShowSettings((v) => !v);
                  setShowToc(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
                style={{
                  backgroundColor: showSettings ? theme.accent : theme.surface,
                  color: showSettings ? "#FFFFFF" : theme.text,
                }}
                title="Tùy chỉnh hiển thị (Phím S)"
              >
                <Settings2 className="h-4 w-4" />
                <span className="hidden sm:inline">Giao diện</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Reader Settings Popover */}
      {showSettings && !zenMode && (
        <div
          className="animate-popover-in fixed right-4 top-14 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border p-4 shadow-2xl sm:right-8"
          style={{
            backgroundColor: theme.surface,
            borderColor: theme.border,
            color: theme.text,
          }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: theme.muted }}
            >
              Tùy chỉnh trang đọc
            </span>
            <button
              onClick={() => setShowSettings(false)}
              className="p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <p className="mb-2 font-semibold">Màu nền</p>
              <div className="grid grid-cols-4 gap-2">
                {(Object.keys(THEME_STYLES) as ReaderTheme[]).map((k) => {
                  const item = THEME_STYLES[k];
                  const active = settings.theme === k;
                  return (
                    <button
                      key={k}
                      onClick={() => onUpdateSettings({ theme: k })}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[10px] font-semibold transition ${
                        active ? "ring-2" : "opacity-80 hover:opacity-100"
                      }`}
                      style={{
                        backgroundColor: item.swatch,
                        color: item.text,
                        borderColor: active ? item.accent : item.border,
                      }}
                    >
                      <span
                        className="h-3 w-3 rounded-full border border-black/15"
                        style={{ backgroundColor: item.accent }}
                      />
                      {item.label.split(" ")[0]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 font-semibold">Phông chữ</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: "lora", label: "Lora (Sách in)" },
                  { id: "newsreader", label: "Newsreader" },
                  { id: "sans", label: "Be Vietnam Pro" },
                  { id: "mono", label: "JetBrains Mono" },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() =>
                      onUpdateSettings({ fontFamily: f.id as ReaderFont })
                    }
                    className="rounded-lg border px-2.5 py-1.5 text-left font-medium transition"
                    style={{
                      backgroundColor:
                        settings.fontFamily === f.id ? theme.accent : theme.bg,
                      color:
                        settings.fontFamily === f.id ? "#FFFFFF" : theme.text,
                      borderColor: theme.border,
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold">Cỡ chữ</span>
                <span className="font-mono-code">{settings.fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    onUpdateSettings({
                      fontSize: Math.max(15, settings.fontSize - 1),
                    })
                  }
                  className="rounded-lg border p-1.5"
                  style={{
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                  }}
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="range"
                  min={15}
                  max={28}
                  value={settings.fontSize}
                  onChange={(e) =>
                    onUpdateSettings({ fontSize: Number(e.target.value) })
                  }
                  className="flex-1 accent-[#2563EB]"
                />
                <button
                  onClick={() =>
                    onUpdateSettings({
                      fontSize: Math.min(28, settings.fontSize + 1),
                    })
                  }
                  className="rounded-lg border p-1.5"
                  style={{
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1.5 font-semibold">
                  Giãn dòng ({settings.lineHeight})
                </p>
                <input
                  type="range"
                  min={1.5}
                  max={2.2}
                  step={0.05}
                  value={settings.lineHeight}
                  onChange={(e) =>
                    onUpdateSettings({ lineHeight: Number(e.target.value) })
                  }
                  className="w-full accent-[#2563EB]"
                />
              </div>

              <div>
                <p className="mb-1.5 font-semibold">Căn lề</p>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    onClick={() => onUpdateSettings({ textAlign: "left" })}
                    className="flex items-center justify-center rounded-lg border py-1.5"
                    style={{
                      backgroundColor:
                        settings.textAlign === "left" ? theme.accent : theme.bg,
                      color:
                        settings.textAlign === "left" ? "#FFF" : theme.text,
                      borderColor: theme.border,
                    }}
                  >
                    <AlignLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ textAlign: "justify" })}
                    className="flex items-center justify-center rounded-lg border py-1.5"
                    style={{
                      backgroundColor:
                        settings.textAlign === "justify"
                          ? theme.accent
                          : theme.bg,
                      color:
                        settings.textAlign === "justify" ? "#FFF" : theme.text,
                      borderColor: theme.border,
                    }}
                  >
                    <AlignJustify className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1.5 font-semibold">Cách đoạn</p>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { id: "compact", label: "Khít" },
                    { id: "normal", label: "Vừa" },
                    { id: "relaxed", label: "Thoáng" },
                  ].map((s) => (
                    <button
                      key={s.id}
                      onClick={() =>
                        onUpdateSettings({
                          paragraphSpacing: s.id as
                            | "compact"
                            | "normal"
                            | "relaxed",
                        })
                      }
                      className="rounded-lg border py-1 text-[11px] font-medium"
                      style={{
                        backgroundColor:
                          spacingKey === s.id ? theme.accent : theme.bg,
                        color: spacingKey === s.id ? "#FFF" : theme.text,
                        borderColor: theme.border,
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 font-semibold">Thụt đầu dòng</p>
                <button
                  onClick={() =>
                    onUpdateSettings({
                      indentFirstLine: !settings.indentFirstLine,
                    })
                  }
                  className="w-full rounded-lg border py-1 text-[11px] font-medium"
                  style={{
                    backgroundColor: settings.indentFirstLine
                      ? theme.accent
                      : theme.bg,
                    color: settings.indentFirstLine ? "#FFF" : theme.text,
                    borderColor: theme.border,
                  }}
                >
                  {settings.indentFirstLine ? "Đang bật" : "Đang tắt"}
                </button>
              </div>
            </div>

            <div>
              <p className="mb-1.5 font-semibold">Khung đọc</p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "narrow", label: "Hẹp" },
                  { id: "medium", label: "Vừa" },
                  { id: "wide", label: "Rộng" },
                ].map((w) => (
                  <button
                    key={w.id}
                    onClick={() =>
                      onUpdateSettings({ maxWidth: w.id as ReaderWidth })
                    }
                    className="rounded-lg border py-1.5 font-medium"
                    style={{
                      backgroundColor:
                        settings.maxWidth === w.id ? theme.accent : theme.bg,
                      color:
                        settings.maxWidth === w.id ? "#FFFFFF" : theme.text,
                      borderColor: theme.border,
                    }}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over TOC Drawer */}
      {showToc && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Mục lục chương">
          <div
            className="animate-fade-in fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setShowToc(false)}
          />
          <aside
            className="animate-drawer-in relative z-10 flex h-full w-full max-w-sm flex-col border-l shadow-2xl"
            style={{
              backgroundColor: theme.bg,
              borderColor: theme.border,
              color: theme.text,
            }}
          >
            <div
              className="flex items-center justify-between border-b px-4 py-3.5"
              style={{ borderColor: theme.border }}
            >
              <h3 className="text-sm font-bold">
                Mục lục ({tocDetail?.chapters.length ?? "..."})
              </h3>
              <button
                onClick={() => setShowToc(false)}
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b p-3 space-y-2.5" style={{ borderColor: theme.border }}>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: theme.muted }}
                />
                <input
                  type="text"
                  value={tocSearch}
                  onChange={(e) => {
                    setTocSearch(e.target.value);
                    setTocChunkIndex(0);
                  }}
                  placeholder="Tìm số hoặc tên chương..."
                  className="w-full rounded-lg border py-1.5 pl-8 pr-7 text-xs focus:outline-none"
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    color: theme.text,
                  }}
                />
                {tocSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setTocSearch("");
                      setTocChunkIndex(0);
                    }}
                    aria-label="Xóa tìm kiếm"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 opacity-60 hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {totalTocChunks > 1 && (
                <div className="relative flex items-center">
                  <div
                    aria-hidden={!canScrollTocChunksLeft}
                    className={`pointer-events-none absolute inset-y-0 left-0 z-10 flex w-9 items-center transition-opacity duration-200 ${
                      canScrollTocChunksLeft ? "opacity-100" : "opacity-0"
                    }`}
                    style={{
                      background: `linear-gradient(to right, ${theme.bg} 35%, transparent 100%)`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => scrollTocChunksBy(-1)}
                      tabIndex={canScrollTocChunksLeft ? 0 : -1}
                      aria-label="Cuộn nhóm chương sang trái"
                      className={`group inline-flex h-7 w-5 items-center justify-start opacity-65 transition-opacity hover:opacity-100 active:scale-90 ${
                        canScrollTocChunksLeft
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                      style={{ color: theme.text }}
                    >
                      <ChevronLeft
                        className="h-4 w-4 transition-transform duration-150 group-hover:-translate-x-0.5"
                        strokeWidth={1.85}
                      />
                    </button>
                  </div>

                  <div
                    ref={tocChunkStripRef}
                    onScroll={updateTocChunkScrollState}
                    className="flex w-full items-center gap-1.5 overflow-x-auto scroll-smooth pr-6"
                  >
                    {tocChunkLabels.map((lbl, idx) => {
                      const active = safeTocChunk === idx;
                      return (
                        <button
                          key={`${lbl}-${idx}`}
                          ref={active ? tocActiveChunkRef : null}
                          type="button"
                          onClick={() => setTocChunkIndex(idx)}
                          className="shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium tabular-nums transition-all duration-150 active:scale-95 whitespace-nowrap"
                          style={{
                            backgroundColor: active ? theme.accent : "transparent",
                            borderColor: active ? theme.accent : theme.border,
                            color: active ? "#FFFFFF" : theme.muted,
                          }}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    aria-hidden={!canScrollTocChunksRight}
                    className={`pointer-events-none absolute inset-y-0 right-0 z-10 flex w-9 items-center justify-end transition-opacity duration-200 ${
                      canScrollTocChunksRight ? "opacity-100" : "opacity-0"
                    }`}
                    style={{
                      background: `linear-gradient(to left, ${theme.bg} 35%, transparent 100%)`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => scrollTocChunksBy(1)}
                      tabIndex={canScrollTocChunksRight ? 0 : -1}
                      aria-label="Cuộn nhóm chương sang phải"
                      className={`group inline-flex h-7 w-5 items-center justify-end opacity-65 transition-opacity hover:opacity-100 active:scale-90 ${
                        canScrollTocChunksRight
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                      style={{ color: theme.text }}
                    >
                      <ChevronRight
                        className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        strokeWidth={1.85}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {!tocDetail ? (
                <p
                  className="py-8 text-center text-xs"
                  style={{ color: theme.muted }}
                >
                  Đang tải mục lục...
                </p>
              ) : visibleTocChapters.length === 0 ? (
                <p
                  className="py-8 text-center text-xs"
                  style={{ color: theme.muted }}
                >
                  Không tìm thấy chương phù hợp.
                </p>
              ) : (
                visibleTocChapters.map((ch) => {
                  const active = ch.index === chapterIndex;
                  return (
                    <button
                      key={`${ch.index}-${ch.file}`}
                      onClick={() => {
                        setShowToc(false);
                        onNavigateChapter(ch.index);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs transition"
                      style={{
                        backgroundColor: active ? theme.accent : "transparent",
                        color: active ? "#FFFFFF" : theme.text,
                      }}
                    >
                      <span className="font-mono-code opacity-60 shrink-0">
                        {ch.index}.
                      </span>
                      <span className="line-clamp-1">{ch.title}</span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Reading Content */}
      <main
        className={`mx-auto px-5 py-8 sm:px-8 sm:py-12 ${WIDTH_CLASS[settings.maxWidth]}`}
      >
        {loading ? (
          <div className="animate-pulse space-y-5 py-8">
            <div className="mx-auto h-7 w-2/3 rounded bg-current opacity-15" />
            <div className="mx-auto h-4 w-1/3 rounded bg-current opacity-10" />
            <div className="space-y-3 pt-6">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="h-4 rounded bg-current opacity-10"
                  style={{ width: `${82 + ((i * 7) % 18)}%` }}
                />
              ))}
            </div>
          </div>
        ) : error || !data ? (
          <div
            className="rounded-2xl border p-8 text-center"
            style={{ backgroundColor: theme.surface, borderColor: theme.border }}
          >
            <p className="text-base font-semibold" style={{ color: theme.accent }}>
              {error || "Không tải được nội dung chương"}
            </p>
            <button
              onClick={onBackToDetail}
              className="mt-4 rounded-xl px-4 py-2 text-xs font-medium text-white"
              style={{ backgroundColor: theme.accent }}
            >
              Quay lại mục lục
            </button>
          </div>
        ) : (
          <article key={`${slug}-${data.chapter.index}`} className="animate-page-enter">
            {/* Chapter Header */}
            <header
              className="mb-8 border-b pb-6 text-center"
              style={{ borderColor: theme.border }}
            >
              <p
                className="text-xs font-semibold tracking-wide"
                style={{ color: theme.muted }}
              >
                {data.novel.title}
              </p>
              <h1 className="mt-2 font-serif-lora text-2xl font-bold leading-snug text-balance sm:text-3xl">
                {formatChapterLabel(data.chapter)}
              </h1>
              <div
                className="mt-3 flex flex-wrap items-center justify-center gap-2.5 text-xs"
                style={{ color: theme.muted }}
              >
                <span>{data.novel.author}</span>
                <span>·</span>
                <span>{data.chapter.wordCount.toLocaleString("vi-VN")} chữ</span>
                <span>·</span>
                <span>~{readingMinutes} phút đọc</span>
              </div>

              <div className="mt-5 flex items-center justify-center gap-2">
                <NavButton
                  disabled={data.chapter.prevIndex === null}
                  onClick={() =>
                    data.chapter.prevIndex !== null &&
                    onNavigateChapter(data.chapter.prevIndex)
                  }
                  theme={theme}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Chương trước
                </NavButton>
                <NavButton onClick={() => setShowToc(true)} theme={theme}>
                  <List className="h-4 w-4" />
                  Mục lục
                </NavButton>
                <NavButton
                  disabled={data.chapter.nextIndex === null}
                  onClick={() =>
                    data.chapter.nextIndex !== null &&
                    onNavigateChapter(data.chapter.nextIndex)
                  }
                  theme={theme}
                  primary
                >
                  Chương sau
                  <ChevronRight className="h-4 w-4" />
                </NavButton>
              </div>
            </header>

            {/* Chapter Body */}
            <div
              className={`${FONT_CLASS[settings.fontFamily]} ${SPACING_CLASS[spacingKey]}`}
              style={{
                fontSize: `${settings.fontSize}px`,
                lineHeight: settings.lineHeight,
                textAlign: settings.textAlign,
              }}
            >
              {data.chapter.paragraphs.map((para, idx) => (
                <p
                  key={idx}
                  className="break-words"
                  style={
                    settings.indentFirstLine ? { textIndent: "1.8em" } : undefined
                  }
                >
                  {para}
                </p>
              ))}
            </div>

            {/* Decorative End Ornament */}
            <div
              className="my-10 flex items-center justify-center gap-3 text-xs opacity-50"
              style={{ color: theme.muted }}
            >
              <span className="h-px w-12 bg-current opacity-40" />
              <span>❖</span>
              <span className="h-px w-12 bg-current opacity-40" />
            </div>

            {/* Rich Bottom Navigation with Next Chapter Preview */}
            <footer className="space-y-4">
              {data.chapter.nextIndex !== null && (
                <button
                  onClick={() => onNavigateChapter(data.chapter.nextIndex!)}
                  className="group flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition hover:brightness-95"
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  }}
                >
                  <div className="min-w-0">
                    <p
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: theme.accent }}
                    >
                      Đọc tiếp chương sau
                    </p>
                    <p className="mt-0.5 truncate text-sm font-bold">
                      {data.chapter.nextTitle ||
                        `Chương ${data.chapter.nextIndex}`}
                    </p>
                  </div>
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white transition group-hover:translate-x-0.5"
                    style={{ backgroundColor: theme.accent }}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </div>
                </button>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <NavButton
                  disabled={data.chapter.prevIndex === null}
                  onClick={() =>
                    data.chapter.prevIndex !== null &&
                    onNavigateChapter(data.chapter.prevIndex)
                  }
                  theme={theme}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Chương trước
                </NavButton>

                <NavButton onClick={() => setShowToc(true)} theme={theme}>
                  <List className="h-4 w-4" />
                  Mục lục
                </NavButton>

                <NavButton
                  disabled={data.chapter.nextIndex === null}
                  onClick={() =>
                    data.chapter.nextIndex !== null &&
                    onNavigateChapter(data.chapter.nextIndex)
                  }
                  theme={theme}
                  primary
                >
                  Chương sau
                  <ChevronRight className="h-4 w-4" />
                </NavButton>
              </div>

              <p
                className="pt-2 text-center text-[11px]"
                style={{ color: theme.muted }}
              >
                Phím tắt: ← / → chuyển chương · M mục lục · S giao diện · F đọc tập trung
              </p>
            </footer>
          </article>
        )}
      </main>

      {/* Mobile Floating Bottom Action Dock */}
      {!zenMode && data && (
        <div
          className="fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border px-2 py-1.5 shadow-xl backdrop-blur-md sm:hidden"
          style={{
            backgroundColor: `${theme.surface}F2`,
            borderColor: theme.border,
          }}
        >
          <button
            disabled={data.chapter.prevIndex === null}
            onClick={() =>
              data.chapter.prevIndex !== null &&
              onNavigateChapter(data.chapter.prevIndex)
            }
            className="rounded-full p-2 disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => setShowToc(true)}
            className="rounded-full px-3 py-1.5 text-xs font-semibold"
          >
            Ch.{data.chapter.position}/{data.novel.chapterCount}
          </button>
          <button
            disabled={data.chapter.nextIndex === null}
            onClick={() =>
              data.chapter.nextIndex !== null &&
              onNavigateChapter(data.chapter.nextIndex)
            }
            className="rounded-full p-2 text-white disabled:opacity-30"
            style={{ backgroundColor: theme.accent }}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function NavButton({
  children,
  disabled,
  onClick,
  theme,
  primary = false,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  theme: (typeof THEME_STYLES)["sepia"];
  primary?: boolean;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-150 active:scale-95 disabled:opacity-35"
      style={{
        backgroundColor: primary ? theme.accent : theme.surface,
        color: primary ? "#FFFFFF" : theme.text,
        borderColor: primary ? theme.accent : theme.border,
      }}
    >
      {children}
    </button>
  );
}
