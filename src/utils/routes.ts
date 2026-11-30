export interface CatalogRouteParams {
  search?: string;
  tag?: string;
  status?: string;
  lang?: string;
  sort?: string;
}

export type RouteState =
  | { view: "home" }
  | ({ view: "catalog" } & CatalogRouteParams)
  | { view: "novel"; slug: string }
  | { view: "reader"; slug: string; chapterIndex: number };

export function parseRoute(pathname: string, searchStr: string): RouteState {
  const readerMatch = pathname.match(/^\/truyen\/([^/]+)\/chuong\/(\d+)\/?$/);
  if (readerMatch) {
    return {
      view: "reader",
      slug: decodeURIComponent(readerMatch[1]),
      chapterIndex: parseInt(readerMatch[2], 10),
    };
  }
  const novelMatch = pathname.match(/^\/truyen\/([^/]+)\/?$/);
  if (novelMatch) {
    return {
      view: "novel",
      slug: decodeURIComponent(novelMatch[1]),
    };
  }

  const params = new URLSearchParams(searchStr);
  const q = params.get("q") || "";
  const tag = params.get("tag") || "all";
  const status = params.get("status") || "all";
  const lang = params.get("lang") || "all";
  const sort = params.get("sort") || "updated";

  if (
    /^\/kho-truyen\/?$/.test(pathname) ||
    Boolean(q) ||
    tag !== "all" ||
    status !== "all" ||
    lang !== "all" ||
    sort !== "updated"
  ) {
    return {
      view: "catalog",
      search: q,
      tag,
      status,
      lang,
      sort,
    };
  }

  return { view: "home" };
}

export function buildRouteUrl(route: RouteState): string {
  if (route.view === "novel") {
    return `/truyen/${encodeURIComponent(route.slug)}`;
  }
  if (route.view === "reader") {
    return `/truyen/${encodeURIComponent(route.slug)}/chuong/${route.chapterIndex}`;
  }
  if (route.view === "catalog") {
    const qs = new URLSearchParams();
    if (route.search) qs.set("q", route.search);
    if (route.tag && route.tag !== "all") qs.set("tag", route.tag);
    if (route.status && route.status !== "all") qs.set("status", route.status);
    if (route.lang && route.lang !== "all") qs.set("lang", route.lang);
    if (route.sort && route.sort !== "updated") qs.set("sort", route.sort);
    const qStr = qs.toString();
    return qStr ? `/kho-truyen?${qStr}` : "/kho-truyen";
  }
  return "/";
}
