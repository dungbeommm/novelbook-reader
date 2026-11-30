import assert from "node:assert/strict";
import test from "node:test";
import { buildRouteUrl, parseRoute } from "./routes";

test("parseRoute resolves home, catalog, novel, and reader paths", () => {
  assert.deepEqual(parseRoute("/", ""), { view: "home" });

  assert.deepEqual(parseRoute("/kho-truyen", ""), {
    view: "catalog",
    search: "",
    tag: "all",
    status: "all",
    lang: "all",
    sort: "updated",
  });

  assert.deepEqual(parseRoute("/kho-truyen", "?tag=Huy%E1%BB%81n+Huy%E1%BB%85n&status=Ho%C3%A0n+Th%C3%A0nh"), {
    view: "catalog",
    search: "",
    tag: "Huyền Huyễn",
    status: "Hoàn Thành",
    lang: "all",
    sort: "updated",
  });

  assert.deepEqual(parseRoute("/truyen/van-co-de-nhat-than", ""), {
    view: "novel",
    slug: "van-co-de-nhat-than",
  });

  assert.deepEqual(parseRoute("/truyen/van-co-de-nhat-than/chuong/12", ""), {
    view: "reader",
    slug: "van-co-de-nhat-than",
    chapterIndex: 12,
  });
});

test("buildRouteUrl constructs clean canonical URLs", () => {
  assert.equal(buildRouteUrl({ view: "home" }), "/");
  assert.equal(buildRouteUrl({ view: "catalog" }), "/kho-truyen");
  assert.equal(
    buildRouteUrl({
      view: "catalog",
      search: "phong thanh duong",
      status: "Hoàn Thành",
      sort: "chapters",
    }),
    "/kho-truyen?q=phong+thanh+duong&status=Ho%C3%A0n+Th%C3%A0nh&sort=chapters"
  );
  assert.equal(
    buildRouteUrl({ view: "novel", slug: "long-phu" }),
    "/truyen/long-phu"
  );
  assert.equal(
    buildRouteUrl({ view: "reader", slug: "long-phu", chapterIndex: 5 }),
    "/truyen/long-phu/chuong/5"
  );
});
