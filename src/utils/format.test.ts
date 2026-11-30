import assert from "node:assert/strict";
import test from "node:test";
import {
  computeChapterChunkLabels,
  filterAndSortChapters,
  formatChapterLabel,
  formatRelativeTimeVi,
} from "./format";

test("formatChapterLabel avoids duplicating Chương prefix", () => {
  assert.equal(
    formatChapterLabel({ index: 1, title: "Chương 1: Tiệm Nhỏ" }),
    "Chương 1: Tiệm Nhỏ"
  );
  assert.equal(
    formatChapterLabel({ index: 1, title: "Chương 1: 1: Chiến Hồn Thánh Thú 1" }),
    "Chương 1: Chiến Hồn Thánh Thú 1"
  );
  assert.equal(
    formatChapterLabel({ index: 1, title: "1: Chiến Hồn Thánh Thú" }),
    "Chương 1: Chiến Hồn Thánh Thú"
  );
  assert.equal(
    formatChapterLabel({ index: 6, title: "6 - Tờ Giấy Ly Hôn" }),
    "Chương 6: Tờ Giấy Ly Hôn"
  );
  assert.equal(
    formatChapterLabel({ index: 2, title: "Nhiệm Vụ Hoàn Thành" }),
    "Chương 2: Nhiệm Vụ Hoàn Thành"
  );
  assert.equal(
    formatChapterLabel({ index: 12, title: "第12章 起源" }),
    "第12章 起源"
  );
  assert.equal(formatChapterLabel({ index: 5, title: "" }), "Chương 5");
});

test("formatRelativeTimeVi formats Vietnamese relative intervals", () => {
  const base = Date.parse("2026-11-29T12:00:00Z");
  assert.equal(formatRelativeTimeVi("2026-11-29T11:59:30Z", base), "Vừa xong");
  assert.equal(formatRelativeTimeVi("2026-11-29T11:45:00Z", base), "15 phút trước");
  assert.equal(formatRelativeTimeVi("2026-11-29T09:00:00Z", base), "3 giờ trước");
  assert.equal(formatRelativeTimeVi("2026-11-20T12:00:00Z", base), "9 ngày trước");
  assert.equal(formatRelativeTimeVi("2024-11-29T12:00:00Z", base), "2 năm trước");
  assert.equal(formatRelativeTimeVi(null, base), "Mới cập nhật");
});

test("filterAndSortChapters filters by number or title and supports reverse order", () => {
  const chapters = [
    { index: 1, title: "Tiệm Nhỏ", file: "1.txt" },
    { index: 2, title: "Nhiệm Vụ Hoàn Thành", file: "2.txt" },
    { index: 10, title: "Rút Thăm", file: "10.txt" },
  ];

  const byNumber = filterAndSortChapters(chapters, "10", false);
  assert.equal(byNumber.length, 1);
  assert.equal(byNumber[0].index, 10);

  const reversed = filterAndSortChapters(chapters, "", true);
  assert.deepEqual(
    reversed.map((c) => c.index),
    [10, 2, 1]
  );
});

test("computeChapterChunkLabels produces clean range pills", () => {
  const chapters = Array.from({ length: 245 }, (_, i) => ({
    index: i + 1,
    title: `Chương ${i + 1}`,
    file: `${i + 1}.txt`,
  }));
  assert.deepEqual(computeChapterChunkLabels(chapters, 100), [
    "1–100",
    "101–200",
    "201–245",
  ]);
});
