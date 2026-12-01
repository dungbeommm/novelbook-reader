import fs from "node:fs/promises";
import path from "node:path";
import { BucketService } from "../server/bucketService.js";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const OUT_FILE = path.join(PUBLIC_DIR, "catalog.json");

async function main() {
  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  const service = new BucketService();
  try {
    console.log(`[build-catalog] Syncing catalog from ${service.bucketId}...`);
    const result = await service.syncCatalog(true);
    // Store summaries only so public/catalog.json stays small and fast to parse in Workers
    const payload = {
      bucketId: service.bucketId,
      bucketMeta: service.bucketMeta,
      lastSyncedAt: service.lastSyncedAt,
      novels: service.novels,
    };
    await fs.writeFile(OUT_FILE, JSON.stringify(payload), "utf8");
    console.log(
      `[build-catalog] Wrote ${result.novelCount} novels to public/catalog.json`
    );
  } catch (err) {
    console.warn(
      `[build-catalog] Sync failed (${err.message}); keeping existing or writing empty fallback.`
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
