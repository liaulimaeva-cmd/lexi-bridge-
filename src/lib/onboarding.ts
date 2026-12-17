import { supabase } from "@/integrations/supabase/client";

/** Saved on the student's own account record, so no table or migration is needed. */
export const SETUP_FLAG = "ai_setup_done";
const seenKey = (userId: string) => `lexi-setup-seen:${userId}`;
// Keeps Skip working in this tab even when the account record cannot be updated.
const seenThisVisit = new Set<string>();

type SetupUser = { id: string; user_metadata?: Record<string, unknown> | null };

/** True once the student saved keys or chose to skip; the setup step is not shown again. */
export function isSetupDone(user: SetupUser | null | undefined): boolean {
  if (!user) return false;
  if (user.user_metadata?.[SETUP_FLAG] === true) return true;
  if (seenThisVisit.has(user.id)) return true;
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(seenKey(user.id)) === "1";
  } catch {
    return false;
  }
}

/** Remembers that the setup step was finished or skipped. Never stores a key. */
export async function markSetupDone(userId: string): Promise<void> {
  seenThisVisit.add(userId);
  try {
    window.localStorage.setItem(seenKey(userId), "1");
  } catch {
    // Blocked storage: the account record below still remembers it.
  }
  const { error } = await supabase.auth.updateUser({ data: { [SETUP_FLAG]: true } });
  if (error) console.error("Could not remember the setup step:", error.message);
}

export function nextStepAfterSignIn(user: SetupUser | null | undefined): "/welcome" | "/dashboard" {
  return isSetupDone(user) ? "/dashboard" : "/welcome";
}

export type AuthCallback =
  | { kind: "none" }
  | { kind: "tokens" }
  | { kind: "code"; code: string }
  | { kind: "token_hash"; tokenHash: string; type: "signup" | "email" }
  | { kind: "error"; reason: "expired" | "other" };

/** Reads what the confirmation link brought back, without exposing any of it to the page. */
export function readAuthCallback(hash: string, search: string): AuthCallback {
  const fromHash = new URLSearchParams(hash.replace(/^#/, ""));
  const fromSearch = new URLSearchParams(search);
  const errorCode = fromHash.get("error_code") ?? fromSearch.get("error_code");
  if (errorCode || fromHash.get("error") || fromSearch.get("error")) {
    const description = (fromHash.get("error_description") ?? fromSearch.get("error_description") ?? "").toLowerCase();
    const expired = errorCode === "otp_expired" || description.includes("expired") || description.includes("invalid");
    return { kind: "error", reason: expired ? "expired" : "other" };
  }
  if (fromHash.get("access_token")) return { kind: "tokens" };
  const code = fromSearch.get("code");
  if (code) return { kind: "code", code };
  const tokenHash = fromSearch.get("token_hash");
  const type = fromSearch.get("type");
  if (tokenHash && (type === "signup" || type === "email")) return { kind: "token_hash", tokenHash, type };
  return { kind: "none" };
}
