import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CircleCheck, MailWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authUserKey } from "@/hooks/use-student";
import { nextStepAfterSignIn, readAuthCallback } from "@/lib/onboarding";
import { Brand } from "./shell";

type View =
  | { state: "checking" }
  | { state: "verified"; next: "/welcome" | "/dashboard" }
  | { state: "failed"; reason: "expired" | "other" | "none" };

export function EmailVerified() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>({ state: "checking" });
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [resendNote, setResendNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    // Read the link's result first: the sign-in library clears it once it has been used.
    const callback = readAuthCallback(window.location.hash, window.location.search);
    void (async () => {
      try {
        if (callback.kind === "code") {
          await supabase.auth.exchangeCodeForSession(callback.code).catch(() => undefined);
        } else if (callback.kind === "token_hash") {
          await supabase.auth.verifyOtp({ token_hash: callback.tokenHash, type: callback.type }).catch(() => undefined);
        }
        const { data } = await supabase.auth.getSession();
        if (!active) return;
        // Never leave confirmation details in the address bar or browser history.
        window.history.replaceState(null, "", window.location.pathname);
        if (data.session) {
          queryClient.setQueryData(authUserKey, data.session.user);
          setView({ state: "verified", next: nextStepAfterSignIn(data.session.user) });
        } else {
          setView({ state: "failed", reason: callback.kind === "error" ? callback.reason : callback.kind === "none" ? "none" : "expired" });
        }
      } catch {
        if (active) setView({ state: "failed", reason: "other" });
      }
    })();
    return () => {
      active = false;
    };
  }, [queryClient]);

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setResendNote({ ok: false, text: "Please enter the email address you registered with." });
      return;
    }
    setSending(true);
    setResendNote(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/email-verified` },
    });
    setSending(false);
    setResendNote(
      error
        ? { ok: false, text: "We could not send a new email right now. Please wait a minute and try again." }
        : { ok: true, text: "If this email still needs confirming, a new link is on its way. Please check your inbox." },
    );
  }

  return (
    <main className="setup-page">
      <div className="setup-card setup-narrow">
        <Brand />
        {view.state === "checking" && (
          <div className="setup-center" role="status">
            <h1>Confirming your email…</h1>
            <p className="sub">This only takes a moment.</p>
          </div>
        )}
        {view.state === "verified" && (
          <div className="setup-center">
            <span className="setup-icon setup-icon-ok"><CircleCheck /></span>
            <h1>Email Verified!</h1>
            <p className="sub">
              Your email has been successfully verified. You're one step closer to a better learning experience.
            </p>
            <Button asChild size="lg" className="w-full mt-6">
              <Link to={view.next} replace>
                Continue to Lexi Bridge <ArrowRight />
              </Link>
            </Button>
          </div>
        )}
        {view.state === "failed" && (
          <div className="setup-center">
            <span className="setup-icon"><MailWarning /></span>
            <h1>{view.reason === "none" ? "Nothing to confirm here" : "This link can't be used"}</h1>
            <p className="sub">
              {view.reason === "expired"
                ? "This confirmation link has expired or was already used. If you have already confirmed your email, simply log in. Otherwise, ask for a new link below."
                : view.reason === "none"
                  ? "Open the confirmation link from your email to verify your account. If you have already confirmed it, simply log in."
                  : "We could not confirm your email with this link. Please log in, or ask for a new link below."}
            </p>
            <Button asChild size="lg" className="w-full mt-6">
              <Link to="/login">Go to Login <ArrowRight /></Link>
            </Button>
            <form onSubmit={resend} noValidate className="setup-resend">
              <div className="field">
                <label htmlFor="resend-email">Need a new confirmation email?</label>
                <input
                  id="resend-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@university.edu"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline" className="w-full" disabled={sending}>
                {sending ? "Sending…" : "Send a new confirmation email"}
              </Button>
              {resendNote && (
                <p className={`setup-note ${resendNote.ok ? "setup-note-ok" : "setup-note-error"}`} role={resendNote.ok ? "status" : "alert"}>
                  {resendNote.text}
                </p>
              )}
            </form>
            <p className="small mt-5">
              <Link to="/signup" className="text-primary">Back to registration</Link>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
