import type { ChapterMeta } from "../types";

export function formatChapterLabel(ch: Pick<ChapterMeta, "index" | "title">): string {
  const title = (ch.title || "").trim();
  if (!title) return `Chương ${ch.index}`;
  if (/^(chương|chuong|quyển|quyen|hồi|hoi|phần|phan|tập|tap|ngoại truyện|ngoai truyen|phiên ngoại|phien ngoai|mở đầu|lời mở đầu|第\s*\d+)/i.test(title)) {
    return title.replace(/^((?:chương|chuong)\s+\d+\s*[:.\-–—]\s*)\d+\s*[:.\-–—]\s*/i, "$1");
  }
  const stripped = title.replace(/^\d+\s*[:.\-–—]\s*/, "").trim();
  if (!stripped) return `Chương ${ch.index}`;
  return `Chương ${ch.index}: ${stripped}`;
}

export function formatRelativeTimeVi(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return "Mới cập nhật";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "Mới cập nhật";

  const diffSec = Math.max(0, Math.floor((nowMs - time) / 1000));
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} ngày trước`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth} tháng trước`;
  const diffYear = Math.floor(diffDay / 365);
  return `${diffYear} năm trước`;
}

export function filterAndSortChapters(
  chapters: ChapterMeta[],
  search: string,
  newestFirst: boolean
): ChapterMeta[] {
  const trimmed = search.trim().toLowerCase();
  let list = chapters;
  if (trimmed) {
    list = chapters.filter(
      (c) =>
        c.title.toLowerCase().includes(trimmed) ||
        String(c.index).includes(trimmed) ||
        formatChapterLabel(c).toLowerCase().includes(trimmed)
    );
  }
  return newestFirst ? [...list].reverse() : list;
}

export function computeChapterChunkLabels(
  chapters: ChapterMeta[],
  chunkSize: number
): string[] {
  const totalChunks = Math.max(1, Math.ceil(chapters.length / chunkSize));
  return Array.from({ length: totalChunks }, (_, idx) => {
    const startItem = chapters[idx * chunkSize];
    const endItem =
      chapters[Math.min((idx + 1) * chunkSize - 1, chapters.length - 1)];
    if (startItem && endItem) {
      return `${startItem.index}–${endItem.index}`;
    }
    return `${idx * chunkSize + 1}`;
  });
}
