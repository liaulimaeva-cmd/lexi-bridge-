
import { createFileRoute } from "@tanstack/react-router";
import { AcademicCalendar } from "@/components/lexi/calendar";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/calendar")({
  staticData: { sitemap: false },
  head: () =>
    pageHead(
      "Academic Calendar",
      "Organize your classes, exams, assignments and presentations in one academic calendar.",
    ),
  component: AcademicCalendar,
});
