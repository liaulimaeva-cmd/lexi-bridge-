import { createFileRoute } from "@tanstack/react-router";
import { Help } from "@/components/lexi/settings";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/help")({
  staticData: { sitemap: true },
  head: () =>
    pageHead(
      "Help & Support",
      "Find answers about your Lexi Bridge account, lectures and study tools.",
    ),
  component: Help,
});
