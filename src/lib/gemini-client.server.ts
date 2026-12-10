// The single place Gemini generation requests leave the server: timeout, bounded
// retries with backoff, Retry-After, one fallback model, classified errors, and
// automatic switching between the student's own keys when a key or its project is the problem.
import {
  FALLBACK_GEMINI_MODEL,
  MAX_PRIMARY_ATTEMPTS,
  PRIMARY_GEMINI_MODEL,
  aiFailureMessage,
  aiErrorMessage,
  canUseFallbackModel,
  classifyGeminiFailure,
  isTemporaryFailure,
  parseRetryAfterMs,
  readGeminiLimit,
  retryDelayMs,
  type AiFailureKind,
} from "@/lib/ai-errors";
import {
  decideFailure,
  detectProject,
  orderCandidates,
  remainingAfterFailure,
  type FailureDecision,
  type GeminiKeyState,
  type GeminiKeyStatus,
} from "@/lib/gemini-keys";

const REQUEST_TIMEOUT_MS = 90_000;
const KEY_SWITCH_PAUSE_MS = 400;
const SUCCESS_NOTE_EVERY_MS = 5 * 60_000;
export const GEMINI_KEY_MISSING = "Gemini API key not found. Please connect Gemini in Settings.";
export const GEMINI_KEYS_OFF = "All your Gemini keys are switched off. Turn one on in Settings.";

export class GeminiRequestError extends Error {
  kind: AiFailureKind;
  /** How long Google asked us to wait, when it said so; lets the caller pause and continue instead of failing. */
  retryAfterMs: number | null;
  constructor(kind: AiFailureKind, retryAfterMs: number | null = null) {
    super(aiErrorMessage(kind, retryAfterMs));
    this.name = "GeminiRequestError";
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

type Options = {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  random?: () => number;
};

type Failure = { ok: false; kind: AiFailureKind; retryAfterMs: number | null; project: string };
type Attempt = { ok: true; response: Response } | Failure;
/** A finished run on one key: on success it says whether the primary model first failed and why. */
type Outcome = { ok: true; response: Response; primaryFailure: Failure | null } | Failure;

function resolve(opts: Options): Required<Options> {
  return {
    fetchImpl: opts.fetchImpl ?? fetch,
    sleep: opts.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))),
    timeoutMs: opts.timeoutMs ?? REQUEST_TIMEOUT_MS,
    random: opts.random ?? Math.random,
  };
}

async function attemptOnce(url: string, init: RequestInit, options: Required<Options>): Promise<Attempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const response = await options.fetchImpl(url, { ...init, signal: controller.signal });
    if (response.ok) return { ok: true, response };
    const body = await response.text().catch(() => "");
    const kind = classifyGeminiFailure(response.status, body);
    // Provider detail stays in server logs; the student sees a clear, safe message. Keys are never logged.
    const limit = response.status === 429 ? readGeminiLimit(body) : null;
    console.error(
      `Gemini request failed (${response.status}, ${kind}${limit ? `, limit: ${limit.unit} per ${limit.scope}` : ""}):`,
      body.slice(0, 500),
    );
    return { ok: false, kind, retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after"), body), project: detectProject(body) };
  } catch (error) {
    const kind: AiFailureKind = controller.signal.aborted ? "timeout" : "network";
    console.error(`Gemini request failed (${kind}):`, error instanceof Error ? error.message : "unknown");
    return { ok: false, kind, retryAfterMs: null, project: "" };
  } finally {
    clearTimeout(timer);
  }
}

/** The retry and fallback-model policy for one key. `first` is an attempt already made with this key. */
async function runPolicy(url: string, init: RequestInit, options: Required<Options>, first?: Failure): Promise<Outcome> {
  let failure: Failure = first ?? { ok: false, kind: "unknown", retryAfterMs: null, project: "" };
  for (let attempt = 0; attempt < MAX_PRIMARY_ATTEMPTS; attempt += 1) {
    const result = attempt === 0 && first ? first : await attemptOnce(url, init, options);
    if (result.ok) return { ok: true, response: result.response, primaryFailure: null };
    failure = { ...result, project: result.project || failure.project };
    if (!isTemporaryFailure(result.kind)) break;
    // A second 90-second wait would hold the request open too long: go to the fallback instead.
    if (result.kind === "timeout" || attempt === MAX_PRIMARY_ATTEMPTS - 1) break;
    const wait = retryDelayMs(attempt, result.retryAfterMs, options.random);
    if (wait === null) break;
    await options.sleep(wait);
  }

  if (canUseFallbackModel(failure.kind) && url.includes(PRIMARY_GEMINI_MODEL)) {
    const fallbackUrl = url.replace(PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL);
    const result = await attemptOnce(fallbackUrl, init, options);
    if (result.ok) {
      console.warn(`Gemini fallback model ${FALLBACK_GEMINI_MODEL} answered after primary failure (${failure.kind}).`);
      return { ok: true, response: result.response, primaryFailure: failure };
    }
    // Report a wrong key from the fallback; otherwise keep the primary model's reason.
    if (result.kind === "invalid_key") failure = { ...failure, kind: "invalid_key" };
    // The main model is out for the day but the fallback is only briefly limited: a short pause can still finish the work.
    else if (failure.kind === "quota" && result.kind === "rate_limited") failure = { ...result, project: result.project || failure.project };
  }
  return failure;
}

/**
 * Drop-in replacement for fetch() on a Gemini generateContent URL with one explicit key.
 * Resolves only with a successful response; otherwise throws GeminiRequestError
 * whose message is safe and specific enough to show to the student.
 */
export async function geminiFetch(url: string, init: RequestInit, opts: Options = {}): Promise<Response> {
  const outcome = await runPolicy(url, init, resolve(opts));
  if (outcome.ok) return outcome.response;
  throw new GeminiRequestError(outcome.kind, outcome.retryAfterMs);
}

/* ---------- The student's key pool ---------- */

export type PoolKey = GeminiKeyState & { secret: string; lastSuccessAt: string | null };
export type KeyPatch = {
  status?: GeminiKeyStatus;
  unavailable_until?: string | null;
  last_success_at?: string;
  last_error?: string;
  last_error_at?: string;
  detected_project?: string;
};
export type GeminiKeyPool = {
  keys: PoolKey[];
  failover: boolean;
  /** Persists what was learned about a key; a failed save never fails the student's request. */
  save: (id: string, patch: KeyPatch) => Promise<void>;
  now?: () => number;
};

function withKey(init: RequestInit, secret: string): RequestInit {
  const headers = new Headers(init.headers);
  headers.set("x-goog-api-key", secret);
  return { ...init, headers };
}

async function remember(pool: GeminiKeyPool, key: PoolKey, patch: KeyPatch): Promise<void> {
  if (patch.status) key.status = patch.status;
  if (patch.unavailable_until !== undefined) key.unavailableUntil = patch.unavailable_until;
  if (patch.last_success_at) key.lastSuccessAt = patch.last_success_at;
  if (patch.detected_project) key.detectedProject = patch.detected_project;
  try {
    await pool.save(key.id, patch);
  } catch (error) {
    console.error("Could not save Gemini key status:", error instanceof Error ? error.message : "unknown");
  }
}

function failurePatch(failure: Failure, decision: FailureDecision, now: number): KeyPatch {
  return {
    ...(decision.status ? { status: decision.status } : {}),
    unavailable_until: decision.restMs !== null ? new Date(now + decision.restMs).toISOString() : null,
    last_error: aiFailureMessage(failure.kind),
    last_error_at: new Date(now).toISOString(),
    ...(failure.project ? { detected_project: failure.project } : {}),
  };
}

/**
 * fetch() for Gemini using the student's connected keys. A quota, rate-limit, rejected-key
 * or project problem moves on to the next key (never one from the same Google project);
 * anything else follows the normal retry policy on the same key. Each key is tried at most
 * once per request, so there is no loop. A safety refusal is a normal answer and is returned as it is.
 */
export async function geminiFetchWithKeys(pool: GeminiKeyPool, url: string, init: RequestInit, opts: Options = {}): Promise<Response> {
  const options = resolve(opts);
  const clock = pool.now ?? Date.now;
  let candidates = orderCandidates(pool.keys, pool.failover, clock());
  if (candidates.length === 0) throw new Error(pool.keys.length > 0 ? GEMINI_KEYS_OFF : GEMINI_KEY_MISSING);
  const severalKeys = pool.failover && pool.keys.filter((key) => key.enabled).length > 1;
  let last: Failure = { ok: false, kind: "unknown", retryAfterMs: null, project: "" };

  const succeed = async (key: PoolKey, outcome: Extract<Outcome, { ok: true }>): Promise<Response> => {
    const now = clock();
    const limited = outcome.primaryFailure ? decideFailure(outcome.primaryFailure.kind, outcome.primaryFailure.retryAfterMs) : null;
    if (outcome.primaryFailure && limited?.status) {
      // The fallback model answered, but this key's main model is still limited: other keys stay preferred.
      await remember(pool, key, { ...failurePatch(outcome.primaryFailure, limited, now), last_success_at: new Date(now).toISOString() });
    } else if (key.status !== "ok" || !key.lastSuccessAt || now - Date.parse(key.lastSuccessAt) > SUCCESS_NOTE_EVERY_MS) {
      await remember(pool, key, { status: "ok", unavailable_until: null, last_success_at: new Date(now).toISOString() });
    }
    return outcome.response;
  };

  while (candidates.length > 0) {
    const key = candidates[0];
    if (!key) break;
    candidates = candidates.slice(1);
    const keyed = withKey(init, key.secret);

    const first = await attemptOnce(url, keyed, options);
    let outcome: Outcome = first.ok ? { ok: true, response: first.response, primaryFailure: null } : first;
    // The last key, or a failure that is not about the key, gets the full retry and fallback-model policy.
    let fullPolicy = false;
    if (!first.ok && (candidates.length === 0 || !decideFailure(first.kind, first.retryAfterMs).switchKey)) {
      outcome = await runPolicy(url, keyed, options, first);
      fullPolicy = true;
    }
    if (outcome.ok) return succeed(key, outcome);

    let decision = decideFailure(outcome.kind, outcome.retryAfterMs);
    // Overload, network trouble or a request Gemini cannot accept would fail on every key.
    if (!decision.switchKey) throw new GeminiRequestError(outcome.kind, outcome.retryAfterMs);

    if (outcome.project) key.detectedProject = outcome.project;
    const { next, sameProject } = remainingAfterFailure(candidates, key, decision);
    if (next.length === 0 && !fullPolicy) {
      // Every other key shares this key's project, so this is the last real chance: use the full policy here.
      outcome = await runPolicy(url, keyed, options, outcome);
      if (outcome.ok) return succeed(key, outcome);
      decision = decideFailure(outcome.kind, outcome.retryAfterMs);
      if (!decision.switchKey) throw new GeminiRequestError(outcome.kind, outcome.retryAfterMs);
    }

    last = outcome;
    const patch = failurePatch(outcome, decision, clock());
    await remember(pool, key, patch);
    for (const sibling of decision.sharedByProject ? sameProject : []) {
      await remember(pool, sibling, {
        ...patch,
        last_error: `Shares a Google project with "${key.label}", which reached its limit.`,
      });
    }
    candidates = decision.sharedByProject ? next : candidates;
    if (candidates.length > 0 && outcome.kind === "rate_limited") await options.sleep(KEY_SWITCH_PAUSE_MS);
  }

  // A per-minute limit passes on its own, so it stays a pause; only used-up quotas on several keys mean nothing is left.
  throw new GeminiRequestError(severalKeys && last.kind === "quota" ? "keys_exhausted" : last.kind, last.retryAfterMs);
}
