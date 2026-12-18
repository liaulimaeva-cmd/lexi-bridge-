import { createFileRoute } from "@tanstack/react-router";
import { Notes } from "@/components/lexi/notes";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/notes")({
  staticData: { sitemap: false },
  head: () =>
    pageHead("AI Notes", "Review standard and simplified lecture notes in Lexi Bridge."),
  component: Notes,
});
