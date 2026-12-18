import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/forgot-password")({
  staticData: { sitemap: false },
  head: () => {
    const head = pageHead("Forgot Password", "Request a password reset for your Lexi Bridge account.");
    return { ...head, meta: [...head.meta, { name: "robots", content: "noindex" }] };
  },
  component: Page,
});
function Page() {
  return <Account mode="forgot" />;
}
