import { createFileRoute } from "@tanstack/react-router";
import { EmailVerified } from "@/components/lexi/email-verified";
import { pageHead } from "@/lib/sample-data";

export const Route = createFileRoute("/email-verified")({
  staticData: { sitemap: false },
  head: () => pageHead("Email Verified", "Confirm your email address to finish creating your Lexi Bridge account."),
  component: Page,
});
function Page() {
  return <EmailVerified />;
}
