import { createFileRoute } from "@tanstack/react-router";
import { Understanding } from "@/components/lexi/academic/understanding";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/understanding")({
  head: () => pageHead("Understanding Gaps", "See which lecture topics are strong, developing, weak or not yet tested, based on your real practice and exam results."),
  component: Understanding,
});
