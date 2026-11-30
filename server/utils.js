export function normalizeBucketId(
  input = "",
  fallback = "uri410/NovelBook_KhoTruyen"
) {
  let raw = String(input || "").trim();
  if (!raw) return fallback;

  // Strip protocol & domain if a full Hugging Face URL or hf:// URI was provided
  raw = raw
    .replace(/^hf:\/\/buckets\//i, "")
    .replace(/^https?:\/\/(www\.)?huggingface\.co\/(api\/)?buckets\//i, "")
    .replace(/^\/?buckets\//i, "")
    .replace(/^\/+/, "");

  // Drop query/hash and keep only <owner>/<bucketName>
  raw = raw.split(/[?#]/)[0];
  const segments = raw.split("/").filter(Boolean);
  if (segments.length >= 2) {
    return `${segments[0]}/${segments[1]}`;
  }

  return fallback;
}

export function stripVietnameseAccents(input = "") {
  return String(input)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function slugify(input = "") {
  const base = stripVietnameseAccents(input)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "truyen";
}

export function encodeBucketPath(relativePath) {
  return relativePath
    .split("/")
    .filter((s) => s.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function parseLinkNext(linkHeader) {
  if (!linkHeader) return null;
  const parts = linkHeader.split(",");
  for (const part of parts) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (match) return match[1];
  }
  return null;
}

export function cleanDescription(raw = "") {
  if (!raw) return { description: "", tags: [] };
  let text = String(raw)
    .replace(/\/r\/n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\"/g, '"')
    .trim();

  // Extract #Tag items (supporting multi-word Vietnamese tags separated by # or newline)
  const tagSet = new Set();
  const lines = text.split("\n");
  const keptLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Detect lines composed predominantly of #Hashtags
    const hashMatches = [...trimmed.matchAll(/#([^\n#]+)/g)].map((m) =>
      m[1].trim().replace(/[.,;!?]+$/, "")
    );
    if (hashMatches.length > 0 && /^(\s*#[^\n#]+)+$/.test(trimmed)) {
      for (const t of hashMatches) {
        if (t && t.length <= 40) tagSet.add(t);
      }
      continue;
    }
    keptLines.push(line);
  }

  // Also extract 【tag】 markers if few #hashtags were present
  if (tagSet.size === 0) {
    for (const m of text.matchAll(/【([^】\n]{2,24})】/g)) {
      const t = m[1].trim();
      if (t) tagSet.add(t);
    }
  }

  const cleaned = keptLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    description: cleaned,
    tags: Array.from(tagSet).slice(0, 12),
  };
}

const CJK_REGEX = /[\u4e00-\u9fff]/g;
const VIET_DIACRITIC_REGEX = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

export function detectLanguage(chapters = [], description = "") {
  const sampleTitles = chapters
    .slice(0, 8)
    .map((c) => c.title || c.file || "")
    .join(" ");
  if (!sampleTitles) {
    const cjkDesc = (description.match(CJK_REGEX) || []).length;
    return cjkDesc > 15 && !VIET_DIACRITIC_REGEX.test(description) ? "zh" : "vi";
  }
  const cjkCount = (sampleTitles.match(CJK_REGEX) || []).length;
  const hasViet = VIET_DIACRITIC_REGEX.test(sampleTitles);
  if (cjkCount >= 6 && !hasViet) return "zh";
  return "vi";
}

export function cleanChapterContent(raw = "") {
  let text = String(raw)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");

  // Trim trailing whitespace on lines and collapse excessive blank lines
  const lines = text.split("\n").map((l) => l.replace(/[ \t]+$/g, ""));
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function parseChapterFromFilename(filename, fallbackIndex) {
  const base = filename.replace(/\.txt$/i, "");
  const m = base.match(/^(\d+)\s*-\s*(.+)$/);
  if (m) {
    return {
      index: parseInt(m[1], 10),
      title: m[2].trim(),
      file: filename,
    };
  }
  return {
    index: fallbackIndex,
    title: base.trim(),
    file: filename,
  };
}

export async function mapWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}
