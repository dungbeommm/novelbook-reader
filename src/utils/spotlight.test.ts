import assert from "node:assert/strict";
import test from "node:test";
import type { NovelSummary } from "../types";
import {
  computeCircularOffset,
  deduplicateSpotlightNovels,
  getFanTransform,
} from "./spotlight";

function makeNovel(slug: string, title: string): NovelSummary {
  return {
    slug,
    title,
    author: "Tác giả",
    status: "Đang Ra",
    tags: [],
    description: "",
    chapterCount: 100,
    hasCover: true,
    coverFile: "cover.jpg",
    language: "vi",
    updatedAt: null,
  };
}

test("deduplicateSpotlightNovels removes duplicate titles and slugs", () => {
  const input = [
    makeNovel("a-1", "Tu Tiên Chế Tạo Tông Môn"),
    makeNovel("a-2", "Tu Tiên Chế Tạo Tông Môn "),
    makeNovel("b-1", "Kiếm Lai"),
    makeNovel("a-1", "Khác tên nhưng trùng slug"),
  ];
  const out = deduplicateSpotlightNovels(input);
  assert.equal(out.length, 2);
  assert.deepEqual(
    out.map((n) => n.slug),
    ["a-1", "b-1"]
  );
});

test("computeCircularOffset maps 5-item deck to -1, 0, 1, 2, 3", () => {
  const offsets = [0, 1, 2, 3, 4].map((i) => computeCircularOffset(i, 1, 5));
  assert.deepEqual(offsets, [-1, 0, 1, 2, 3]);
});

test("getFanTransform layers active card highest and hides out-of-range cards", () => {
  const center = getFanTransform(0, false);
  const right1 = getFanTransform(1, false);
  const left1 = getFanTransform(-1, false);
  const hidden = getFanTransform(4, false);

  assert.equal(center.zIndex, 30);
  assert.equal(center.opacity, 1);
  assert.ok(right1.zIndex < center.zIndex);
  assert.ok(left1.x < 0 && right1.x > 0);
  assert.equal(hidden.visible, false);
  assert.equal(hidden.opacity, 0);
});
