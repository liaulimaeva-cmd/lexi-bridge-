import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/login")({
  staticData: { sitemap: true },
  head: () => pageHead("Login", "Return to your Lexi Bridge student learning account."),
  component: Page,
});
function Page() {
  return <Account mode="login" />;
}
