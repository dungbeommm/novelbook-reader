import fs from "node:fs/promises";
import path from "node:path";
import { BucketService } from "../server/bucketService.js";
import {
  applyInfoToSummary,
  encodeBucketPath,
  mapWithConcurrency,
} from "../server/utils.js";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const OUT_FILE = path.join(PUBLIC_DIR, "catalog.json");
const MAX_DETAIL_FETCH = Number(process.env.BUILD_CATALOG_DETAIL_LIMIT || 120);

let rateLimited = false;

async function fetchInfoOnly(service, summary) {
  if (rateLimited) return summary;
  const infoUrl = `${service.resolveBase}/${encodeBucketPath(`${summary.folder}/info.json`)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(infoUrl, {
      headers: { "User-Agent": "NovelBookReader-Build/1.0" },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (res.status === 429) {
      rateLimited = true;
      console.warn("[build-catalog] HF returned 429; stopping detail fetch");
      return summary;
    }
    if (res.ok) {
      const info = await res.json();
      applyInfoToSummary(summary, info); // chapters counted, then discarded
    }
  } catch {
    // keep the lightweight summary
  }
  return summary;
}

function isStaleCatalog(existing) {
  if (!existing || existing.v !== 2) return true;
  const total = (existing.head?.length || 0) + (existing.tail?.length || 0);
  if (total === 0) return true;
  // Pre-TongKho catalogs stored bare root folder names; those paths no
  // longer resolve, so they must be rebuilt even without FORCE_SYNC.
  const sampleFolder =
    existing.tail?.[0]?.[0] || existing.head?.[0]?.folder || "";
  return !sampleFolder.includes("/");
}

async function main() {
  await fs.mkdir(PUBLIC_DIR, { recursive: true });

  if (process.env.FORCE_SYNC !== "1") {
    try {
      const existing = JSON.parse(await fs.readFile(OUT_FILE, "utf8"));
      if (!isStaleCatalog(existing)) {
        console.log(
          `[build-catalog] Using existing v2 public/catalog.json (${
            (existing.head?.length || 0) + (existing.tail?.length || 0)
          } novels).`
        );
        return;
      }
      console.log("[build-catalog] Existing catalog is stale (pre-TongKho paths); rebuilding");
    } catch {
      // proceed to build
    }
  }

  const service = new BucketService();
  try {
    console.log(`[build-catalog] Discovering novels from ${service.bucketId}...`);
    const [bucketMeta, discovered] = await Promise.all([
      service.fetchBucketMeta().catch(() => null),
      service.discoverSummaries(),
    ]);

    // Canonical order + slug assignment across the whole catalog first, so
    // head/tail slugs never collide.
    const ordered = service.buildCanonicalRecords(discovered);
    const headSummaries = ordered.slice(0, MAX_DETAIL_FETCH);
    const tailSummaries = ordered.slice(MAX_DETAIL_FETCH);

    console.log(
      `[build-catalog] Found ${ordered.length} novels; fetching details for top ${headSummaries.length}...`
    );
    const headRecords = await mapWithConcurrency(headSummaries, 4, (summary) =>
      fetchInfoOnly(service, summary)
    );

    // Compact tuples for the remaining novels: [folder, slug, updatedAt].
    // Folder is the full TongKho path; the worker derives title/genre from it.
    const tailTuples = tailSummaries.map((n) => [
      n.folder,
      n.slug,
      n.updatedAt || "",
    ]);

    const tagCounts = new Map();
    const statusCounts = {};
    let viCount = 0;
    let zhCount = 0;
    for (const n of ordered) {
      statusCounts[n.status] = (statusCounts[n.status] || 0) + 1;
      if (n.language === "zh") zhCount++;
      else viCount++;
      for (const t of n.tags || []) {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      }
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
      totalCount: ordered.length,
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
