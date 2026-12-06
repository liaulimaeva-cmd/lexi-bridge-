import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "@/components/lexi/landing";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Lexi Bridge",
      "Understand Every Lecture. Master Every Word. English and Korean lecture learning for international students.",
    ),
  component: Landing,
});
