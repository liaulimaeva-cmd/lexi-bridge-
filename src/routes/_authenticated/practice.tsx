
import { createFileRoute } from "@tanstack/react-router";
import { Practice } from "@/components/lexi/practice";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/practice")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Vocabulary Practice",
      "Practice academic vocabulary with flashcards, multiple choice, translation and other learning exercises.",
    ),
  component: Practice,
});
