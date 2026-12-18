import { createFileRoute } from "@tanstack/react-router";
import { MyLectures } from "@/components/lexi/lectures";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/lectures")({
  staticData: { sitemap: false },
  head: () =>
    pageHead("My Lectures", "Revisit your saved lectures, academic vocabulary and notes."),
  component: MyLectures,
});
