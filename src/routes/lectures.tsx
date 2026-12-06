import { createFileRoute } from "@tanstack/react-router";
import { MyLectures } from "@/components/lexi/lectures";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/lectures")({
  head: () =>
    pageHead("My Lectures", "Revisit your saved lecture samples, academic vocabulary and notes."),
  component: MyLectures,
});
