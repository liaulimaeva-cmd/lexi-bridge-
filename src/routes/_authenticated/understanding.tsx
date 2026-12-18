import { createFileRoute } from "@tanstack/react-router";
import { Understanding } from "@/components/lexi/academic/understanding";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/understanding")({
  staticData: { sitemap: false },
  head: () => pageHead("Learning Progress", "See which lecture topics are strong, developing, weak or not yet tested, based on your real practice and exam results."),
  component: Understanding,
});
