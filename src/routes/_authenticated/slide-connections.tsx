import { createFileRoute } from "@tanstack/react-router";
import { SlideConnections } from "@/components/lexi/academic/slide-connections";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/slide-connections")({
  staticData: { sitemap: false },
  head: () => pageHead("Slide Connections", "Connect presentation slides to the matching parts of your lecture transcripts."),
  component: SlideConnections,
});
