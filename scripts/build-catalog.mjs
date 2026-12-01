import fs from "node:fs/promises";
import path from "node:path";
import { BucketService } from "../server/bucketService.js";
import {
  cleanDescription,
  detectLanguage,
  encodeBucketPath,
  mapWithConcurrency,
  slugify,
  stripVietnameseAccents,
} from "../server/utils.js";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const OUT_FILE = path.join(PUBLIC_DIR, "catalog.json");
const MAX_DETAIL_FETCH = Number(process.env.BUILD_CATALOG_DETAIL_LIMIT || 120);

async function fetchInfoOnly(service, dir) {
  const folder = dir.path;
  const infoUrl = `${service.resolveBase}/${encodeBucketPath(`${folder}/info.json`)}`;
  let info = null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(infoUrl, {
      headers: { "User-Agent": "NovelBookReader-Build/1.0" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (res.ok) {
      info = await res.json();
    }
  } catch {
    // fallback to folder summary
  }

  const rawTitle = (info?.title || folder).trim();
  const author = (info?.author || "Đang cập nhật").trim();
  const status = (info?.status || "Đang cập nhật").trim();
  const { description, tags } = cleanDescription(info?.description || "");
  const chapters = Array.isArray(info?.chapters) ? info.chapters : [];
  const language = detectLanguage(chapters, description);
  const hasCover =
    typeof info?.cover === "string" ? info.cover.trim().length > 0 : false;
  const chapterCount = chapters.length;
  const totalChapters = Math.max(
    chapterCount,
    Number(info?.total_chapters || 0)
  );

  return {
    folder,
    title: rawTitle,
    author,
    status,
    description,
    tags,
    language,
    hasCover,
    coverFile: info?.cover || (hasCover ? "cover.png" : ""),
    totalChapters,
    chapterCount,
    updatedAt: dir.uploadedAt || null,
  };
}

async function main() {
  await fs.mkdir(PUBLIC_DIR, { recursive: true });

  if (process.env.FORCE_SYNC !== "1") {
    try {
      const existing = JSON.parse(await fs.readFile(OUT_FILE, "utf8"));
      if (existing?.v === 2 && (existing.head?.length || existing.tail?.length)) {
        console.log(
          `[build-catalog] Using existing v2 public/catalog.json (${
            (existing.head?.length || 0) + (existing.tail?.length || 0)
          } novels).`
        );
        return;
      }
    } catch {
      // proceed to build
    }
  }

  const service = new BucketService();
  try {
    console.log(`[build-catalog] Fetching root tree from ${service.bucketId}...`);
    const [bucketMeta, rootItems] = await Promise.all([
      service.fetchBucketMeta().catch(() => null),
      service.fetchTreePaginated(""),
    ]);

    const storyDirs = rootItems
      .filter(
        (item) =>
          item.type === "directory" &&
          !item.path.startsWith("_") &&
          !item.path.startsWith(".")
      )
      .sort((a, b) => {
        const tA = a.uploadedAt ? Date.parse(a.uploadedAt) : 0;
        const tB = b.uploadedAt ? Date.parse(b.uploadedAt) : 0;
        return tB - tA;
      });

    const headDirs = storyDirs.slice(0, MAX_DETAIL_FETCH);
    const tailDirs = storyDirs.slice(MAX_DETAIL_FETCH);

    console.log(
      `[build-catalog] Found ${storyDirs.length} novels; fetching details for top ${headDirs.length}...`
    );

    const headRecords = await mapWithConcurrency(headDirs, 4, (dir) =>
      fetchInfoOnly(service, dir)
    );

    // Sort headRecords canonically and assign slugs across ALL novels
    headRecords.sort((a, b) => {
      const tA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      if (tB !== tA) return tB - tA;
      return a.title.localeCompare(b.title, "vi");
    });

    const usedSlugs = new Map();
    const assignSlug = (titleOrFolder) => {
      const baseSlug = slugify(titleOrFolder);
      const count = (usedSlugs.get(baseSlug) || 0) + 1;
      usedSlugs.set(baseSlug, count);
      return count === 1 ? baseSlug : `${baseSlug}-${count}`;
    };

    for (const rec of headRecords) {
      rec.slug = assignSlug(rec.title || rec.folder);
    }

    // Compact tuples for remaining ~23k novels: [folder, slug, updatedAt]
    const tailTuples = tailDirs.map((dir) => [
      dir.path,
      assignSlug(dir.path),
      dir.uploadedAt || "",
    ]);

    // Precompute facets, featured, rankings once at build time
    const tagCounts = new Map();
    const statusCounts = {};
    let viCount = tailTuples.length;
    let zhCount = 0;

    for (const n of headRecords) {
      statusCounts[n.status] = (statusCounts[n.status] || 0) + 1;
      if (n.language === "zh") zhCount++;
      else viCount++;
      for (const t of n.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
    }
    if (tailTuples.length > 0) {
      statusCounts["Đang cập nhật"] =
        (statusCounts["Đang cập nhật"] || 0) + tailTuples.length;
    }

    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([name, count]) => ({ name, count }));

    const featured = headRecords
      .filter((n) => n.hasCover && n.description && n.description.length > 60)
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 6);

    const rankings = [...headRecords]
      .sort((a, b) => b.chapterCount - a.chapterCount)
      .slice(0, 10);

    const payload = {
      v: 2,
      bucketId: service.bucketId,
      bucketMeta,
      lastSyncedAt: new Date().toISOString(),
      totalCount: headRecords.length + tailTuples.length,
      facets: {
        statuses: statusCounts,
        tags: topTags,
        languages: { vi: viCount, zh: zhCount },
      },
      featured,
      rankings,
      head: headRecords,
      tail: tailTuples,
    };

    await fs.writeFile(OUT_FILE, JSON.stringify(payload), "utf8");
    console.log(
      `[build-catalog] Wrote v2 catalog (${payload.totalCount} novels) to public/catalog.json`
    );
  } catch (err) {
    console.warn(
      `[build-catalog] Sync failed (${err.message}); writing empty fallback.`
    );
    try {
      await fs.access(OUT_FILE);
    } catch {
      await fs.writeFile(
        OUT_FILE,
        JSON.stringify({
          v: 2,
          bucketId: service.bucketId,
          bucketMeta: null,
          lastSyncedAt: null,
          totalCount: 0,
          facets: { statuses: {}, tags: [], languages: { vi: 0, zh: 0 } },
          featured: [],
          rankings: [],
          head: [],
          tail: [],
        }),
        "utf8"
      );
    }
  }
}

main();
