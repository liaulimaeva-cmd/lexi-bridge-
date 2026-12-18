import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isSetupDone } from "@/lib/onboarding";

// Client-only gate: the session lives in browser storage, which the server cannot read.
export const Route = createFileRoute("/_authenticated")({
  staticData: { sitemap: "exclude-subtree" },
  ssr: false,
  beforeLoad: async ({ location }) => {
    // No stored session (never signed in, signed out, or it expired and could not be renewed).
    const { data: stored } = await supabase.auth.getSession();
    if (!stored.session) throw redirect({ to: "/login" });
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      // Drop a stored session the server no longer accepts, so Login does not bounce back here.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      throw redirect({ to: "/login" });
    }
    // New students finish (or skip) the AI setup step once before entering the app.
    if (!isSetupDone(data.user) && location.pathname !== "/welcome") throw redirect({ to: "/welcome" });
  },
  component: () => <Outlet />,
});
