import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/lexi/dashboard";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () =>
    pageHead(
      "Student Dashboard",
      "Your Lexi Bridge lectures, vocabulary, notes and learning progress in one place.",
    ),
  component: Dashboard,
});
