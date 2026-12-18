import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { sitemapStaticPaths, sitemapXML } from "@/lib/sitemap";

describe("public sitemap", () => {
  it("includes public pages but never a private subtree, even if a child opts in", () => {
    const root = createRootRoute({ staticData: { sitemap: false } });
    const home = createRoute({ getParentRoute: () => root, path: "/", staticData: { sitemap: true } });
    const help = createRoute({ getParentRoute: () => root, path: "help", staticData: { sitemap: true } });
    const reset = createRoute({ getParentRoute: () => root, path: "reset-password", staticData: { sitemap: false } });
    const privateLayout = createRoute({ getParentRoute: () => root, id: "_authenticated", staticData: { sitemap: "exclude-subtree" } });
    const dashboard = createRoute({ getParentRoute: () => privateLayout, path: "dashboard", staticData: { sitemap: true } });
    const lecture = createRoute({ getParentRoute: () => privateLayout, path: "lectures/$lectureId", staticData: { sitemap: true } });
    const router = createRouter({ routeTree: root.addChildren([home, help, reset, privateLayout.addChildren([dashboard, lecture])]) });
    expect(sitemapStaticPaths(router)).toEqual(["/", "/help"]);
  });

  it("uses the canonical production origin, deduplicates URLs, and omits invented lastmod dates", () => {
    const xml = sitemapXML("https://lexi-bridge-qorz.vercel.app/", [{ path: "/" }, { path: "/help" }, { path: "/" }]);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml.match(/<loc>/g)).toHaveLength(2);
    expect(xml).toContain("<loc>https://lexi-bridge-qorz.vercel.app/</loc>");
    expect(xml).toContain("<loc>https://lexi-bridge-qorz.vercel.app/help</loc>");
    expect(xml).not.toContain("lastmod");
  });
});