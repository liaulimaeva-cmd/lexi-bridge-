import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { authUserKey, useAuthUser } from "@/hooks/use-student";
import { friendlyAuthError, validateAccount, type AccountMode } from "@/lib/auth-helpers";
import { readAuthCallback } from "@/lib/onboarding";
import type { NativeLanguage } from "@/lib/languages";
import { Brand } from "./shell";
import { HeroLogo } from "./logo";
import { NativeLanguageSelect } from "./language-preferences";

type Notice = { kind: "error" | "success"; text: string };

export function Account({ mode }: { mode: AccountMode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: user, isPending: userPending } = useAuthUser();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nativeLanguage, setNativeLanguage] = useState<NativeLanguage>("Korean");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  // Students who are already signed in go straight to their Dashboard.
  useEffect(() => {
    if (user && (mode === "login" || mode === "signup")) {
      void navigate({ to: "/dashboard", replace: true });
    }
  }, [user, mode, navigate]);

  // Older confirmation emails still open this page; explain a used or expired link plainly.
  useEffect(() => {
    if (mode !== "login") return;
    if (readAuthCallback(window.location.hash, window.location.search).kind !== "error") return;
    window.history.replaceState(null, "", window.location.pathname);
    setNotice({
      kind: "error",
      text: "This confirmation link has expired or was already used. If you have already confirmed your email, log in below.",
    });
  }, [mode]);

  const title =
    mode === "login"
      ? "Welcome back."
      : mode === "signup"
        ? "Your next chapter starts here."
        : mode === "forgot"
          ? "Forgot your password?"
          : "Set a new password";
  const resetUnavailable = mode === "reset" && !userPending && !user && !done;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const problem = validateAccount(mode, { fullName, email, password, nativeLanguage });
    if (problem) {
      setNotice({ kind: "error", text: problem });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        queryClient.setQueryData(authUserKey, data.user);
        await navigate({ to: "/dashboard", replace: true });
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/email-verified`,
            // The database creates the profile from these two values.
            data: { full_name: fullName.trim(), native_language: nativeLanguage },
          },
        });
        if (error) throw error;
        if (data.session) {
          queryClient.setQueryData(authUserKey, data.session.user);
          await navigate({ to: "/dashboard", replace: true });
        } else if (data.user && data.user.identities && data.user.identities.length === 0) {
          setNotice({
            kind: "error",
            text: "An account with this email already exists. Try logging in instead.",
          });
        } else {
          setDone(true);
          setPassword("");
          setNotice({
            kind: "success",
            text: `Almost there. We sent a confirmation link to ${email.trim()}. Open it to confirm your email and finish setting up Lexi Bridge.`,
          });
        }
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        setDone(true);
        setNotice({
          kind: "success",
          text: "If an account exists for that email, a password reset link is on its way.",
        });
      } else {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setDone(true);
        setPassword("");
        setNotice({ kind: "success", text: "Your password has been updated." });
      }
    } catch (error) {
      setNotice({
        kind: "error",
        text: friendlyAuthError(error as { code?: string; message?: string }),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-visual">
        <div>
          <HeroLogo />
          <h2 className="text-4xl mt-5 leading-snug">
            Understand lectures.
            <br />
            Master concepts.
          </h2>
          <p className="mt-5 leading-relaxed">
            Prepare for exams and study with confidence, in the language you think in.
          </p>
        </div>
      </section>
      <section className="auth-form">
        <div>
          <Brand />
          <h1>{title}</h1>
          <p className="sub">
            {mode === "login"
              ? "Continue your learning journey with Lexi Bridge."
              : mode === "signup"
                ? "Join a world of learning, in your language."
                : mode === "forgot"
                  ? "Enter your student email to request a reset link."
                  : "Choose a new password for your student account."}
          </p>
          {resetUnavailable ? (
            <p className="empty-note auth-message auth-error" role="alert">
              This reset link is invalid or has expired.{" "}
              <Link to="/forgot-password" className="text-primary font-medium">
                Request a new link
              </Link>
            </p>
          ) : (
            <form onSubmit={submit} noValidate>
              {mode === "signup" && (
                <div className="field">
                  <label htmlFor="name">Full name</label>
                  <input
                    id="name"
                    autoComplete="name"
                    placeholder="Your full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
              )}
              {mode !== "reset" && (
                <div className="field">
                  <label htmlFor="email">Email address</label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@university.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              )}
              {mode !== "forgot" && (
                <div className="field">
                  <div className="flex justify-between">
                    <label htmlFor="password">
                      {mode === "reset" ? "New password" : "Password"}
                    </label>
                    {mode === "login" && (
                      <Link to="/forgot-password" className="text-primary text-xs">
                        Forgot password?
                      </Link>
                    )}
                  </div>
                  <input
                    id="password"
                    type="password"
                    minLength={8}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "login" ? "Your password" : "At least 8 characters"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              )}
              {mode === "signup" && (
                <NativeLanguageSelect
                  id="native"
                  value={nativeLanguage}
                  onChange={setNativeLanguage}
                />
              )}
              <Button className="w-full" size="lg" type="submit" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "login"
                    ? "Login"
                    : mode === "signup"
                      ? "Create student account"
                      : mode === "forgot"
                        ? "Send reset link"
                        : "Update password"}
                <ArrowRight />
              </Button>
            </form>
          )}
          {notice && (
            <p
              className={`empty-note auth-message ${notice.kind === "error" ? "auth-error" : ""}`}
              role={notice.kind === "error" ? "alert" : "status"}
            >
              {notice.text}
            </p>
          )}
          {mode === "reset" && done && (
            <Button asChild variant="link" className="w-full mt-2">
              <Link to="/dashboard">
                Go to your Dashboard <ArrowRight />
              </Link>
            </Button>
          )}
          <p className="small text-center mt-6">
            {mode === "login" ? (
              <>
                New to Lexi Bridge?{" "}
                <Link to="/signup" className="text-primary font-medium">
                  Sign up
                </Link>
              </>
            ) : mode === "signup" ? (
              <>
                Already have an account?{" "}
                <Link to="/login" className="text-primary font-medium">
                  Login
                </Link>
              </>
            ) : (
              <Link to="/login" className="text-primary">
                Back to login
              </Link>
            )}
          </p>
          <Link to="/" className="flex justify-center items-center gap-2 small mt-6">
            <ArrowLeft size={14} />
            Back to Lexi Bridge
          </Link>
        </div>
      </section>
    </main>
  );
}
