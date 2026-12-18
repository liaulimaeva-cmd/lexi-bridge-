
import { createFileRoute } from "@tanstack/react-router";
import { MyCourses } from "@/components/lexi/courses";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/courses")({
  staticData: { sitemap: false },
  head: () =>
    pageHead("My Courses", "Organize your lectures by course."),
  component: MyCourses,
});
