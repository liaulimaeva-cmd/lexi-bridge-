import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/signup")({
  staticData: { sitemap: true },
  head: () =>
    pageHead(
      "Sign Up",
      "Create your Lexi Bridge student account to save lectures and track learning progress.",
    ),
  component: Page,
});
function Page() {
  return <Account mode="signup" />;
}
