import assert from "node:assert/strict";
import test from "node:test";
import {
  applyInfoToSummary,
  isRootStoryDir,
  normalizeBucketId,
  parseStoryFolder,
  summaryFromStoryFolder,
} from "./utils.js";

test("normalizeBucketId extracts owner/name from full Hugging Face bucket URLs", () => {
  assert.equal(
    normalizeBucketId("https://huggingface.co/buckets/uri410/NovelBook_KhoTruyen"),
    "uri410/NovelBook_KhoTruyen"
  );
  assert.equal(
    normalizeBucketId(
      "https://huggingface.co/buckets/uri410/NovelBook_KhoTruyen/tree/some-folder?foo=1"
    ),
    "uri410/NovelBook_KhoTruyen"
  );
  assert.equal(
    normalizeBucketId("https://huggingface.co/api/buckets/uri410/NovelBook_KhoTruyen/"),
    "uri410/NovelBook_KhoTruyen"
  );
  assert.equal(
    normalizeBucketId("hf://buckets/uri410/NovelBook_KhoTruyen"),
    "uri410/NovelBook_KhoTruyen"
  );
  assert.equal(
    normalizeBucketId("uri410/NovelBook_KhoTruyen"),
    "uri410/NovelBook_KhoTruyen"
  );
  assert.equal(normalizeBucketId(""), "uri410/NovelBook_KhoTruyen");
});

test("parseStoryFolder extracts genre/translation group from TongKho paths", () => {
  assert.deepEqual(
    parseStoryFolder("TongKho/DaDich/Action/Truyện Hay"),
    { title: "Truyện Hay", genre: "Action", translationStatus: "DaDich" }
  );
  assert.deepEqual(parseStoryFolder("Truyện Ở Gốc"), {
    title: "Truyện Ở Gốc",
    genre: "",
    translationStatus: "",
  });
});

test("summaryFromStoryFolder is lightweight and keeps status filter values intact", () => {
  const s = summaryFromStoryFolder("TongKho/ChuaDich/Chơi Ngạnh/Truyện Chưa Dịch");
  assert.equal(s.title, "Truyện Chưa Dịch");
  assert.deepEqual(s.tags, ["Chơi Ngạnh"]);
  assert.equal(s.language, "zh");
  assert.equal(s.status, "Đang cập nhật");
  assert.equal(s.enriched, false);
  assert.equal("chapters" in s, false);
});

test("applyInfoToSummary enriches summary and returns chapters separately", () => {
  const s = summaryFromStoryFolder("TongKho/DaDich/Action/Truyện Hay");
  const chapters = applyInfoToSummary(s, {
    title: "Truyện Hay?",
    author: "Tác Giả",
    status: "Hoàn Thành",
    description: "Mô tả",
    cover: "cover.png",
    total_chapters: 2,
    chapters: [
      { index: 1, title: "Mở đầu", file: "0001 - Mở đầu.txt" },
      { index: 2, title: "Tiếp", file: "0002 - Tiếp.txt" },
    ],
  });
  assert.equal(chapters.length, 2);
  assert.equal(s.author, "Tác Giả");
  assert.equal(s.status, "Hoàn Thành");
  assert.equal(s.chapterCount, 2);
  assert.equal(s.enriched, true);
  assert.equal("chapters" in s, false);
});

test("isRootStoryDir excludes TongKho/Log and hidden dirs", () => {
  assert.equal(isRootStoryDir("TongKho"), false);
  assert.equal(isRootStoryDir("Log"), false);
  assert.equal(isRootStoryDir("_catalog_tongkho"), false);
  assert.equal(isRootStoryDir("Truyện Ở Gốc"), true);
});
