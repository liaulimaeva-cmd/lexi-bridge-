
import { createFileRoute } from "@tanstack/react-router";
import { LectureContentPractice } from "@/components/lexi/lecture-content-practice";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/lecture-content-practice")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Lecture Content Practice",
      "Practice concepts, understand lecture content and apply what you have learned with AI-generated exercises.",
    ),
  component: LectureContentPractice,
});

 