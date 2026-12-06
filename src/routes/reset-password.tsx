import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/reset-password")({
  head: () =>
    pageHead("Reset Password", "Choose a new password for your Lexi Bridge student account."),
  component: Page,
});
function Page() {
  return <Account mode="reset" />;
}
