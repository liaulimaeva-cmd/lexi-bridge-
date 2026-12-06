import { createFileRoute } from "@tanstack/react-router";
import { Account } from "@/components/lexi/account";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/signup")({
  head: () =>
    pageHead(
      "Sign Up",
      "Create a Lexi Bridge student account. Account services are not yet connected.",
    ),
  component: Page,
});
function Page() {
  return <Account mode="signup" />;
}
