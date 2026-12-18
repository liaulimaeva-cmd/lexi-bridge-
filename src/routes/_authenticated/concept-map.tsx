import { createFileRoute } from "@tanstack/react-router";
import { ConceptMap } from "@/components/lexi/academic/concept-map";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/concept-map")({
  staticData: { sitemap: false },
  head: () => pageHead("Concept Map", "Explore an interactive map of connected academic concepts from your course lectures and presentations."),
  component: ConceptMap,
});
