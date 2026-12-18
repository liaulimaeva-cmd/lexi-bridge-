import { createFileRoute } from "@tanstack/react-router";
import { Vocabulary } from "@/components/lexi/vocabulary";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/vocabulary")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "My Vocabulary",
      "Explore academic vocabulary with Korean translations, definitions and examples.",
    ),
  component: Vocabulary,
});
