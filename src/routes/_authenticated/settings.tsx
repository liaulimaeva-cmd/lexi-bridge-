import { createFileRoute } from "@tanstack/react-router";
import { Settings } from "@/components/lexi/settings";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/settings")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Student Settings",
      "Manage your Lexi Bridge profile and native language, and view integration status.",
    ),
  component: Settings,
});
