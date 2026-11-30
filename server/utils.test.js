import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBucketId } from "./utils.js";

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
