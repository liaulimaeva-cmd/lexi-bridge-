import { createFileRoute } from "@tanstack/react-router";
import { Assignments } from "@/components/lexi/academic/assignments";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/assignments")({
  staticData: { sitemap: false },
  head: () => pageHead("Assignment Decoder", "Understand university assignment instructions: tasks, requirements, unclear points and a step-by-step plan."),
  component: Assignments,
});
