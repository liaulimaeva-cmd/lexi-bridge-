import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "@/components/lexi/landing";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () =>
    pageHead(
      "Lexi Bridge",
      "The AI-powered academic learning platform for international students. Understand lectures, master concepts, prepare for exams and study with confidence.",
    ),
  component: Landing,
});
