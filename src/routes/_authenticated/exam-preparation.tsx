
import { createFileRoute } from "@tanstack/react-router";
import { ExamPreparation } from "@/components/lexi/exam-preparation";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/exam-preparation")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Exam Preparation",
      "Prepare for university exams with AI-generated mock exams based on your lectures.",
    ),
  component: ExamPreparation,
});

