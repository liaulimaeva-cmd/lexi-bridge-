import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/lexi/dashboard";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/dashboard")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Overview",
      "Your courses, recent activity, learning insights and next steps in Lexi Bridge.",
    ),
  component: Dashboard,
});
