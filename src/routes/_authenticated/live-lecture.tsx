import { createFileRoute } from "@tanstack/react-router";
import { LiveLecture } from "@/components/lexi/lectures";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/live-lecture")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Live Lecture",
      "Choose lecture and native languages in the Lexi Bridge lecture workspace.",
    ),
  component: LiveLecture,
});
