import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AlertCircle, Loader2, RefreshCw, Settings, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aiFailureKindFromMessage, aiProgressHint } from "@/lib/ai-errors";

/** Shared loading, empty, error and AI-progress states so every screen behaves the same way. */

export function LoadingState({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="state-loading" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <span className="skeleton" key={index} style={{ width: `${92 - index * 14}%` }} aria-hidden />
      ))}
      <p className="small" aria-hidden>{label}</p>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="state-empty">
      <span className="icon-box lilac"><Icon size={20} /></span>
      <h3>{title}</h3>
      {text && <p className="sub text-sm">{text}</p>}
      {children && <div className="state-actions">{children}</div>}
    </div>
  );
}

/** Explains what happened and what the student can do; links to Settings when the key is the problem. */
export function ErrorState({
  message,
  onRetry,
  retrying = false,
}: {
  message: string;
  onRetry?: (() => void) | undefined;
  retrying?: boolean;
}) {
  if (!message) return null;
  const kind = aiFailureKindFromMessage(message);
  return (
    <div className="state-error" role="alert">
      <AlertCircle size={18} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p>{message}</p>
        {(onRetry || kind === "invalid_key" || kind === "quota" || kind === "permission" || kind === "keys_exhausted") && (
          <div className="state-actions">
            {onRetry && (
              <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={retrying}>
                <RefreshCw /> {retrying ? "Trying again…" : "Try again"}
              </Button>
            )}
            {(kind === "invalid_key" || kind === "quota" || kind === "permission" || kind === "keys_exhausted") && (
              <Button asChild size="sm" variant="ghost">
                <Link to="/settings"><Settings /> Open Settings</Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Shown while an AI request runs: what is happening, how long it has taken, and an
 * honest note that temporary Gemini failures are retried automatically.
 */
export function AiProgress({ active, label }: { active: boolean; label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!active) return null;
  return (
    <div className="ai-progress" role="status" aria-live="polite">
      <Loader2 size={18} className="ai-spin shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{label}</p>
        <p className="small">{aiProgressHint(seconds)}</p>
        <div className="ai-progress-bar" aria-hidden><span /></div>
      </div>
      <span className="small tabular-nums" aria-hidden>{seconds}s</span>
    </div>
  );
}
