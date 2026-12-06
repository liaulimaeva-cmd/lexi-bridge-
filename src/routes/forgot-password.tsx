import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/forgot-password")({
  head: () => pageHead("Forgot Password", "Request a password reset for your Lexi Bridge account."),
  component: Page,
});
function Page() {
  return <Account mode="forgot" />;
}
