
import { createMiddleware } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";

export const supabaseAuthClientMiddleware = createMiddleware({
  type: "function",
}).client(async ({ next }) => {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.access_token) {
    throw new Error("Please sign in to continue.");
  }

  return next({
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
  });
});
