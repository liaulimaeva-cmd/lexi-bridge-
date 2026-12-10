// Browser-safe rules for Gemini failures: what went wrong, whether a retry can
// help, how long to wait, and what the student is told. No keys or network here.

export type AiFailureKind =
  | "overloaded"
  | "rate_limited"
  | "quota"
  | "invalid_key"
  | "permission"
  | "keys_exhausted"
  | "still_limited"
  | "network"
  | "timeout"
  | "invalid_input"
  | "model_unavailable"
  | "unknown";

export const PRIMARY_GEMINI_MODEL = "gemini-3.1-flash-lite";
/** Used only when the primary model is unavailable; it works with the student's same Gemini key. */
export const FALLBACK_GEMINI_MODEL = "gemini-2.5-flash";

export const MAX_PRIMARY_ATTEMPTS = 3;
/** Longest pause the server will wait before a retry; longer waits fail fast with a clear message. */
export const MAX_RETRY_WAIT_MS = 15_000;

export type GeminiLimit = {
  /** How long the limit lasts: a minute, a day, or "none" when Google gives this project no allowance for the model at all. */
  scope: "minute" | "day" | "none" | "unknown";
  unit: "requests" | "tokens" | "unknown";
};

/**
 * Read which limit a Gemini 429 answer is about. Google's general wording ("check your plan and
 * billing details", "free_tier_requests") is the same for every limit, so only the limit's own
 * identifier (quotaId), its value and explicit "per day"/"per minute" wording are trusted.
 */
export function readGeminiLimit(bodyText: string): GeminiLimit {
  const ids = [...bodyText.matchAll(/"quotaId"\s*:\s*"([^"]+)"/g)].map((match) => match[1] ?? "");
  const text = bodyText.toLowerCase();
  const tokens = ids.some((id) => /token/i.test(id)) || /token_count|tokens? per minute|input tokens/.test(text);
  const unit: GeminiLimit["unit"] = tokens ? "tokens" : ids.length > 0 || /requests/.test(text) ? "requests" : "unknown";
  // An allowance of zero never returns by waiting: the model is simply not offered to this project.
  if (/"quotaValue"\s*:\s*"0"/.test(bodyText) || /limit:\s*0(?![\d.])/.test(text)) return { scope: "none", unit };
  if (ids.some((id) => /per\s?day/i.test(id)) || /per\s?day|daily (?:limit|quota)/.test(text)) return { scope: "day", unit };
  if (ids.some((id) => /per\s?minute/i.test(id)) || /per\s?minute/.test(text)) return { scope: "minute", unit };
  return { scope: "unknown", unit };
}

/** Classify an HTTP failure from Gemini by status code and error body. */
export function classifyGeminiFailure(status: number, bodyText = ""): AiFailureKind {
  const body = bodyText.toLowerCase();
  if (status === 401 || /api_key_invalid|api key not valid|api key expired|reported as leaked/.test(body)) {
    return "invalid_key";
  }
  // The key itself is accepted, but its Google project may not use the Gemini API (not enabled, restricted, suspended).
  if (status === 403) return "permission";
  if (status === 429) {
    // A daily limit cannot be fixed by waiting a few seconds; a per-minute limit (requests or tokens) can.
    // A limit of unknown length is treated as short: it is retried a bounded number of times, never assumed gone for the day.
    const { scope } = readGeminiLimit(bodyText);
    return scope === "day" || scope === "none" ? "quota" : "rate_limited";
  }
  if (status === 404) return "model_unavailable";
  if (status === 408 || status === 504) return "timeout";
  if (status === 500 || status === 502 || status === 503) return "overloaded";
  if (status === 400 || status === 413 || status === 422) return "invalid_input";
  return "unknown";
}

/** Only temporary failures are retried; a wrong key or bad input never is. */
export function isTemporaryFailure(kind: AiFailureKind): boolean {
  return kind === "overloaded" || kind === "rate_limited" || kind === "network" || kind === "timeout";
}

/** A different model can help when the primary is overloaded, limited, missing or out of quota. */
export function canUseFallbackModel(kind: AiFailureKind): boolean {
  return isTemporaryFailure(kind) || kind === "model_unavailable" || kind === "quota";
}

/**
 * Read how long Gemini asks us to wait: the Retry-After header (seconds or a date)
 * or the RetryInfo "retryDelay" in the error body. Returns null when neither is given.
 */
export function parseRetryAfterMs(header: string | null, bodyText = "", now = Date.now()): number | null {
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(bodyText);
  if (match) return Math.round(Number(match[1]) * 1000);
  const duration = /"retryDelay"\s*:\s*\{\s*"seconds"\s*:\s*"?(\d+)"?(?:\s*,\s*"nanos"\s*:\s*(\d+))?/.exec(bodyText);
  if (duration) return Number(duration[1]) * 1000 + Math.ceil(Number(duration[2] ?? 0) / 1_000_000);
  return null;
}

/**
 * Wait before retry number `attempt` (0-based): exponential backoff with jitter,
 * or the server's requested wait when it gave one. Returns null when the requested
 * wait is longer than we are willing to hold the student's request open.
 */
export function retryDelayMs(attempt: number, retryAfterMs: number | null, random: () => number = Math.random): number | null {
  if (retryAfterMs !== null) {
    return retryAfterMs > MAX_RETRY_WAIT_MS ? null : retryAfterMs + 250;
  }
  const base = Math.min(1000 * 2 ** attempt, 8000);
  return Math.round(base + random() * 500);
}

const messages: Record<AiFailureKind, string> = {
  overloaded:
    "Gemini is overloaded right now. Lexi Bridge retried automatically without success. Your work is safe — please try again in a minute.",
  rate_limited:
    "Your Gemini key is receiving too many requests per minute. Please wait about a minute, then try again. Your work is safe.",
  quota:
    "Your Gemini API quota is used up for now. It resets automatically (usually daily); you can also check your usage in Google AI Studio or connect another key in Settings.",
  invalid_key:
    "Your Gemini API key was rejected. Please reconnect a valid key in Settings, then try again.",
  permission:
    "Google refused this Gemini key because its project is not allowed to use the Gemini API (it may be disabled or restricted). Check the key's project in Google AI Studio, or use another key in Settings.",
  keys_exhausted:
    "All your connected Gemini keys have reached their limits for now. Your work is safe — try again later, or add a key from a different Google project in Settings.",
  still_limited:
    "Gemini is still limiting requests for your key after several automatic pauses. Everything analysed so far is saved — generate again in a few minutes and Lexi Bridge continues from where it stopped.",
  network:
    "Lexi Bridge could not reach Gemini because of a connection problem. Check your internet connection and try again.",
  timeout:
    "Gemini took too long to answer. Try again, or use a shorter selection or fewer materials.",
  invalid_input:
    "Gemini could not accept this request. The material may be too long or in an unsupported format — try a smaller selection.",
  model_unavailable:
    "The Gemini model is not available for your key right now. Please try again later.",
  unknown: "Gemini could not complete this request. Your work is safe — please try again.",
};

export function aiFailureMessage(kind: AiFailureKind): string {
  return messages[kind];
}

/** Recognise the failure kind from a message shown to the student (errors cross the server boundary as text). */
export function aiFailureKindFromMessage(message: string): AiFailureKind | null {
  message = message.replace(/ Google retry delay: \d+ ms\.$/, "");
  const found = (Object.keys(messages) as AiFailureKind[]).find((kind) => messages[kind] === message);
  if (found) return found;
  if (/api key not found|connect gemini in settings|gemini keys are switched off/i.test(message)) return "invalid_key";
  return null;
}

/** Safe retry metadata survives RPC error serialization and ordinary Error rewrapping. */
export function aiErrorMessage(kind: AiFailureKind, retryAfterMs: number | null): string {
  const message = aiFailureMessage(kind);
  return retryAfterMs !== null && Number.isFinite(retryAfterMs) && retryAfterMs >= 0
    ? `${message} Google retry delay: ${Math.ceil(retryAfterMs)} ms.` : message;
}

export function aiRetryAfterMs(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "retryAfterMs" in error && typeof error.retryAfterMs === "number" && Number.isFinite(error.retryAfterMs) && error.retryAfterMs >= 0) return error.retryAfterMs;
  const match = / Google retry delay: (\d+) ms\.$/.exec(error instanceof Error ? error.message : "");
  return match ? Number(match[1]) : null;
}

/** Messages shown while an AI request is running, by seconds elapsed. Honest about automatic retries. */
export function aiProgressHint(elapsedSeconds: number): string {
  if (elapsedSeconds < 12) return "Working on it…";
  if (elapsedSeconds < 35) return "Still working — longer materials take a little more time.";
  if (elapsedSeconds < 75) {
    return "This is taking longer than usual. If Gemini is busy, Lexi Bridge retries automatically — no need to click again.";
  }
  return "Gemini is slow right now. Lexi Bridge is still trying and will tell you clearly if it cannot finish.";
}
