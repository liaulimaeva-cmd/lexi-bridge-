// Browser-safe rules for a student's Gemini keys: which key is tried first, when a
// failure means "switch key", how long a key rests, and what Settings may show.
// No secrets and no network here.
import type { AiFailureKind } from "@/lib/ai-errors";

export const MAX_GEMINI_KEYS = 10;
/** Keys tried inside one request, so a long list can never become a long loop. */
export const MAX_KEYS_PER_REQUEST = 5;
/** Google does not tell us when a quota returns, so an exhausted key is simply tried again after this rest. */
export const QUOTA_REST_MS = 60 * 60_000;
export const RATE_LIMIT_REST_MS = 60_000;
export const MIN_RATE_LIMIT_REST_MS = 5_000;
export const MAX_RATE_LIMIT_REST_MS = 10 * 60_000;

export type GeminiKeyStatus = "ok" | "quota_exhausted" | "rate_limited" | "invalid" | "permission";
export type GeminiKeyState = {
  id: string;
  label: string;
  projectLabel: string;
  detectedProject: string;
  isPrimary: boolean;
  enabled: boolean;
  status: GeminiKeyStatus;
  unavailableUntil: string | null;
  position: number;
  createdAt: string;
};
export type DisplayStatus = "active" | "available" | "quota_exhausted" | "rate_limited" | "invalid" | "permission" | "disabled";

/** Keys with the same project share one quota. A project number reported by Google wins over the student's label. */
export function projectGroup(key: Pick<GeminiKeyState, "projectLabel" | "detectedProject">): string | null {
  const detected = key.detectedProject.trim();
  if (detected) return `project:${detected}`;
  const label = key.projectLabel.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  return label ? `label:${label}` : null;
}

export function isResting(key: Pick<GeminiKeyState, "status" | "unavailableUntil">, now: number): boolean {
  if (key.status !== "quota_exhausted" && key.status !== "rate_limited") return false;
  return key.unavailableUntil !== null && Date.parse(key.unavailableUntil) > now;
}

/** A key can be used when it is on, not rejected by Google, and not resting after a limit. */
export function isUsable(key: GeminiKeyState, now: number): boolean {
  return key.enabled && key.status !== "invalid" && key.status !== "permission" && !isResting(key, now);
}

function byPreference(a: GeminiKeyState, b: GeminiKeyState): number {
  if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
  if (a.position !== b.position) return a.position - b.position;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * The keys one request may try, in order. Primary first, then the others. With automatic
 * failover off only the preferred key is used. When every key is resting, the one due back
 * soonest is tried once, so a student with a single key is never blocked by our own bookkeeping.
 */
export function orderCandidates<T extends GeminiKeyState>(keys: T[], failover: boolean, now: number): T[] {
  const enabled = keys.filter((key) => key.enabled).sort(byPreference);
  if (enabled.length === 0) return [];
  if (!failover) return enabled.slice(0, 1);
  const usable = enabled.filter((key) => isUsable(key, now));
  if (usable.length > 0) return usable.slice(0, MAX_KEYS_PER_REQUEST);
  const resting = enabled
    .filter((key) => key.status === "quota_exhausted" || key.status === "rate_limited")
    .sort((a, b) => Date.parse(a.unavailableUntil ?? "") - Date.parse(b.unavailableUntil ?? ""));
  return (resting.length > 0 ? resting : enabled).slice(0, 1);
}

export type FailureDecision = {
  /** What to remember about the key; null leaves the key as it is. */
  status: GeminiKeyStatus | null;
  restMs: number | null;
  /** Whether another key could succeed where this one failed. */
  switchKey: boolean;
  /** Whether keys of the same Google project would fail the same way. */
  sharedByProject: boolean;
};

/**
 * Only failures that belong to the key or its project move the request to another key.
 * A bad request, an overloaded service or a network problem would fail on every key,
 * so those never switch; a refusal for safety arrives as a normal answer and never reaches here.
 */
export function decideFailure(kind: AiFailureKind, retryAfterMs: number | null): FailureDecision {
  switch (kind) {
    case "quota":
      return { status: "quota_exhausted", restMs: QUOTA_REST_MS, switchKey: true, sharedByProject: true };
    case "rate_limited":
      return {
        status: "rate_limited",
        // Google's own figure when it gave one (a per-minute limit often clears in seconds); a minute otherwise.
        restMs: retryAfterMs === null ? RATE_LIMIT_REST_MS : Math.min(MAX_RATE_LIMIT_REST_MS, Math.max(MIN_RATE_LIMIT_REST_MS, retryAfterMs + 1000)),
        switchKey: true,
        sharedByProject: true,
      };
    case "invalid_key":
      return { status: "invalid", restMs: null, switchKey: true, sharedByProject: false };
    case "permission":
      return { status: "permission", restMs: null, switchKey: true, sharedByProject: false };
    default:
      return { status: null, restMs: null, switchKey: false, sharedByProject: false };
  }
}

/** After a quota or rate limit, keys known to be in the same project are skipped: they share that limit. */
export function remainingAfterFailure<T extends GeminiKeyState>(remaining: T[], failed: GeminiKeyState, decision: FailureDecision): {
  next: T[];
  sameProject: T[];
} {
  const group = projectGroup(failed);
  if (!decision.sharedByProject || !group) return { next: remaining, sameProject: [] };
  return {
    next: remaining.filter((key) => projectGroup(key) !== group),
    sameProject: remaining.filter((key) => projectGroup(key) === group),
  };
}

/** What Settings shows. "Active" is the key the next request will use first. */
export function displayStatus(key: GeminiKeyState, keys: GeminiKeyState[], failover: boolean, now: number): DisplayStatus {
  if (!key.enabled) return "disabled";
  if (key.status === "invalid" || key.status === "permission") return key.status;
  if (isResting(key, now)) return key.status === "quota_exhausted" ? "quota_exhausted" : "rate_limited";
  const first = orderCandidates(keys, failover, now)[0];
  return first?.id === key.id ? "active" : "available";
}

export const statusLabels: Record<DisplayStatus, string> = {
  active: "Active",
  available: "Available",
  quota_exhausted: "Quota exhausted",
  rate_limited: "Rate limited",
  invalid: "Invalid",
  permission: "Project problem",
  disabled: "Disabled",
};

export function maskKey(hint: string): string {
  return hint ? `••••••••${hint}` : "••••••••";
}

/** Google sometimes names the project in an error ("consumer":"projects/123…"). Returns "" when it does not. */
export function detectProject(bodyText: string): string {
  const match = /projects?\/(\d{6,})/.exec(bodyText) ?? /project[_ ](?:number|id)["':=\s]+"?(\d{6,})/i.exec(bodyText);
  return match?.[1] ?? "";
}

/** Names of other keys that share this key's project, for the note in Settings. */
export function sharedQuotaWith(key: GeminiKeyState, keys: GeminiKeyState[]): string[] {
  const group = projectGroup(key);
  if (!group) return [];
  return keys.filter((other) => other.id !== key.id && projectGroup(other) === group).map((other) => other.label);
}
