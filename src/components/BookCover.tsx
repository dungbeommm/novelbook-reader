import { useState } from "react";
import { getCoverUrl } from "../api";
import type { NovelSummary } from "../types";

const PALETTES = [
  { bg: "from-[#1E3A5F] via-[#152943] to-[#0D1A2B]", accent: "#93C5FD", text: "#F8FAFC" },
  { bg: "from-[#4C1D3D] via-[#37142C] to-[#230B1C]", accent: "#F9A8D4", text: "#FDF2F8" },
  { bg: "from-[#1B4332] via-[#133024] to-[#0B1E16]", accent: "#86EFAC", text: "#F0FDF4" },
  { bg: "from-[#3B2F2F] via-[#2A2020] to-[#1A1313]", accent: "#FCD34D", text: "#FFFBEB" },
  { bg: "from-[#2E294E] via-[#211D3A] to-[#141125]", accent: "#C4B5FD", text: "#F5F3FF" },
  { bg: "from-[#5C2018] via-[#421610] to-[#290C08]", accent: "#FDBA74", text: "#FFF7ED" },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface BookCoverProps {
  novel: Pick<NovelSummary, "slug" | "title" | "author" | "hasCover" | "language">;
  className?: string;
  size?: "xs" | "sm" | "md" | "lg";
  zoomOnHover?: boolean;
}

function getMonogram(title: string): string {
  const words = (title || "N").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0] || "N").slice(0, 2).toUpperCase();
}

export function BookCover({
  novel,
  className = "",
  size = "md",
  zoomOnHover = false,
}: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const showRealCover = novel.hasCover && !imgFailed;
  const palette = PALETTES[hashString(novel.title || novel.slug) % PALETTES.length];

  const titleClasses =
    size === "sm"
      ? "text-[10px] leading-snug line-clamp-3"
      : size === "lg"
      ? "text-xl leading-snug line-clamp-4"
      : "text-sm leading-snug line-clamp-4";

  const authorClasses =
    size === "sm"
      ? "text-[9px] truncate"
      : size === "lg"
      ? "text-xs truncate"
      : "text-[11px] truncate";

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-stone-200/80 select-none ${className}`}
    >
      {showRealCover ? (
        <>
          {!imgLoaded && (
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-stone-200 via-stone-100 to-stone-200" />
          )}
          <img
            src={getCoverUrl(novel.slug)}
            alt={novel.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
            className={`h-full w-full object-cover transition-all duration-300 ${
              imgLoaded ? "opacity-100" : "opacity-0"
            } ${zoomOnHover ? "group-hover:scale-[1.03]" : ""}`}
          />
        </>
      ) : size === "xs" ? (
        <div
          className={`relative flex h-full w-full items-center justify-center bg-gradient-to-br ${palette.bg} text-center transition-transform duration-300 ${
            zoomOnHover ? "group-hover:scale-[1.03]" : ""
          }`}
          style={{ color: palette.text }}
        >
          <div className="pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-gradient-to-r from-black/30 via-white/10 to-transparent" />
          <span
            className="relative z-10 font-serif-lora text-xs font-bold tracking-wider"
            style={{ color: palette.accent }}
          >
            {getMonogram(novel.title)}
          </span>
        </div>
      ) : (
        <div
          className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br ${palette.bg} p-3 text-center transition-transform duration-300 ${
            zoomOnHover ? "group-hover:scale-[1.03]" : ""
          }`}
          style={{ color: palette.text }}
        >
          {/* Subtle book spine sheen */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/25 via-white/10 to-transparent" />

          <div className="relative z-10 flex items-center justify-center pt-1.5">
            <span
              className="text-[9px] font-bold tracking-[0.22em] uppercase opacity-85"
              style={{ color: palette.accent }}
            >
              {novel.language === "zh" ? "Nguyên Tác" : "NovelBook"}
            </span>
          </div>

          <div className="relative z-10 my-auto px-1.5">
            <h4 className={`font-serif-lora font-bold drop-shadow-xs ${titleClasses}`}>
              {novel.title}
            </h4>
          </div>

          <div className="relative z-10 pb-1.5">
            <div
              className="mx-auto mb-1.5 h-px w-8 opacity-45"
              style={{ backgroundColor: palette.accent }}
            />
            <p className={`opacity-80 font-medium ${authorClasses}`}>{novel.author}</p>
          </div>
        </div>
      )}
    </div>
  );
}
