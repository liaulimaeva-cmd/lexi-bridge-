import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { getAiPause, subscribeAiPause } from "@/lib/ai-pause";
import { AlertCircle, Check, Hourglass, Loader2, RefreshCw, Settings, type LucideIcon } from "lucide-react";
import type { SaveState } from "@/hooks/use-autosave";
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

/**
 * Shown on every signed-in screen while a Gemini request is paused for a short limit:
 * what is waiting, a countdown, and that it continues by itself.
 */
export function AiPauseNotice() {
  const pause = useSyncExternalStore(subscribeAiPause, getAiPause, () => null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!pause) return;
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [pause]);

  if (!pause) return null;
  const seconds = Math.max(0, Math.ceil((pause.until - Date.now()) / 1000));
  return (
    <div className="ai-pause" role="status" aria-live="polite">
      <Hourglass size={18} className="shrink-0" aria-hidden />
      <div className="min-w-0">
        <p className="font-semibold">Gemini asked for a short pause</p>
        <p className="small">
          {pause.label} continues automatically in <span className="tabular-nums">{seconds}</span> s. Nothing is lost — no need to click again.
        </p>
      </div>
    </div>
  );
}

/** Autosave indicator: saving, saved, or a plain explanation with a retry when the device refused the save. */
export function SaveStatus({ state, onRetry, savedLabel = "Saved on this device" }: { state: SaveState; onRetry?: () => void; savedLabel?: string }) {
  if (state === "idle") return null;
  return (
    <span className={`save-status ${state}`} role="status" aria-live="polite">
      {state === "saving" && <><Loader2 size={14} className="ai-spin" aria-hidden /> Saving…</>}
      {state === "saved" && <><Check size={14} aria-hidden /> {savedLabel}</>}
      {state === "error" && (
        <>
          <AlertCircle size={14} aria-hidden /> Not saved — this device's storage is full or blocked.
          {onRetry && <button type="button" className="save-status-retry" onClick={onRetry}>Try again</button>}
        </>
      )}
    </span>
  );
}
