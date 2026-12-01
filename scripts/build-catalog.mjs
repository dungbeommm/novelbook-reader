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
const MAX_CATALOG_ITEMS = Number(process.env.BUILD_CATALOG_MAX_ITEMS || 3000);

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
    sourceType: info ? "info-json" : "dir-index",
    searchKey: stripVietnameseAccents(`${rawTitle} ${author} ${folder}`),
  };
}

async function main() {
  await fs.mkdir(PUBLIC_DIR, { recursive: true });

  // Skip if a non-empty catalog.json is already present (unless FORCE_SYNC=1)
  if (process.env.FORCE_SYNC !== "1") {
    try {
      const existing = JSON.parse(await fs.readFile(OUT_FILE, "utf8"));
      if (Array.isArray(existing?.novels) && existing.novels.length > 0) {
        console.log(
          `[build-catalog] Using existing public/catalog.json (${existing.novels.length} novels).`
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
    const tailDirs = storyDirs.slice(MAX_DETAIL_FETCH, MAX_CATALOG_ITEMS);

    console.log(
      `[build-catalog] Found ${storyDirs.length} novels; indexing top ${Math.min(storyDirs.length, MAX_CATALOG_ITEMS)} (details for ${headDirs.length})...`
    );

    const headRecords = await mapWithConcurrency(headDirs, 4, (dir) =>
      fetchInfoOnly(service, dir)
    );

    const tailRecords = tailDirs.map((dir) => ({
      folder: dir.path,
      title: dir.path,
      author: "Đang cập nhật",
      status: "Đang cập nhật",
      description: "",
      tags: [],
      language: "vi",
      hasCover: false,
      coverFile: "",
      totalChapters: 0,
      chapterCount: 0,
      updatedAt: dir.uploadedAt || null,
    }));

    const allRecords = service.buildCanonicalRecords([
      ...headRecords,
      ...tailRecords,
    ]);

    // Assign deterministic slugs and omit searchKey to keep catalog.json under ~1MB for Worker CPU limit
    const usedSlugs = new Map();
    for (const rec of allRecords) {
      const baseSlug = slugify(rec.title || rec.folder);
      const count = (usedSlugs.get(baseSlug) || 0) + 1;
      usedSlugs.set(baseSlug, count);
      rec.slug = count === 1 ? baseSlug : `${baseSlug}-${count}`;
      delete rec.searchKey;
      delete rec.sourceType;
    }

    const payload = {
      bucketId: service.bucketId,
      bucketMeta,
      lastSyncedAt: new Date().toISOString(),
      novels: allRecords,
    };
    await fs.writeFile(OUT_FILE, JSON.stringify(payload), "utf8");
    console.log(
      `[build-catalog] Wrote ${allRecords.length} novels to public/catalog.json`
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
          bucketId: service.bucketId,
          bucketMeta: null,
          lastSyncedAt: null,
          novels: [],
        }),
        "utf8"
      );
    }
  }
}

main();
