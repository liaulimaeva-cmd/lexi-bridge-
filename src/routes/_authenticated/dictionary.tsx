import { createFileRoute } from "@tanstack/react-router";
import { Dictionary } from "@/components/lexi/academic/dictionary";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/dictionary")({
  staticData: { sitemap: false },
  head: () => pageHead("Academic Dictionary", "Your personal dictionary of academic terms collected from your lectures, with translations, definitions and context."),
  component: Dictionary,
});
