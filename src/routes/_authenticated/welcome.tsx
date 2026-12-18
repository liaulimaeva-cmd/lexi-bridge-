import { createFileRoute } from "@tanstack/react-router";
import { AiSetup } from "@/components/lexi/ai-setup";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/_authenticated/welcome")({
  staticData: { sitemap: false },
  head: () => pageHead("Set Up Your AI Experience", "Connect your AI services to unlock the full learning experience with Lexi Bridge."),
  component: Page,
});
function Page() {
  return <AiSetup />;
}
