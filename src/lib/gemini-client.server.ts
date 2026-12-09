// The single place Gemini generation requests leave the server: timeout, bounded
// retries with backoff, Retry-After, one fallback model and classified errors.
import {
  FALLBACK_GEMINI_MODEL,
  MAX_PRIMARY_ATTEMPTS,
  PRIMARY_GEMINI_MODEL,
  aiFailureMessage,
  canUseFallbackModel,
  classifyGeminiFailure,
  isTemporaryFailure,
  parseRetryAfterMs,
  retryDelayMs,
  type AiFailureKind,
} from "@/lib/ai-errors";

const REQUEST_TIMEOUT_MS = 90_000;

export class GeminiRequestError extends Error {
  kind: AiFailureKind;
  constructor(kind: AiFailureKind) {
    super(aiFailureMessage(kind));
    this.name = "GeminiRequestError";
    this.kind = kind;
  }
}

type Options = {
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  random?: () => number;
};

type Attempt = { ok: true; response: Response } | { ok: false; kind: AiFailureKind; retryAfterMs: number | null };

async function attemptOnce(url: string, init: RequestInit, options: Required<Options>): Promise<Attempt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);
  try {
    const response = await options.fetchImpl(url, { ...init, signal: controller.signal });
    if (response.ok) return { ok: true, response };
    const body = await response.text().catch(() => "");
    const kind = classifyGeminiFailure(response.status, body);
    // Provider detail stays in server logs; the student sees a clear, safe message.
    console.error(`Gemini request failed (${response.status}, ${kind}):`, body.slice(0, 500));
    return { ok: false, kind, retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after"), body) };
  } catch (error) {
    const kind: AiFailureKind = controller.signal.aborted ? "timeout" : "network";
    console.error(`Gemini request failed (${kind}):`, error instanceof Error ? error.message : "unknown");
    return { ok: false, kind, retryAfterMs: null };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Drop-in replacement for fetch() on a Gemini generateContent URL.
 * Resolves only with a successful response; otherwise throws GeminiRequestError
 * whose message is safe and specific enough to show to the student.
 */
export async function geminiFetch(url: string, init: RequestInit, opts: Options = {}): Promise<Response> {
  const options: Required<Options> = {
    fetchImpl: opts.fetchImpl ?? fetch,
    sleep: opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    timeoutMs: opts.timeoutMs ?? REQUEST_TIMEOUT_MS,
    random: opts.random ?? Math.random,
  };

  let failure: AiFailureKind = "unknown";
  for (let attempt = 0; attempt < MAX_PRIMARY_ATTEMPTS; attempt += 1) {
    const result = await attemptOnce(url, init, options);
    if (result.ok) return result.response;
    failure = result.kind;
    if (!isTemporaryFailure(result.kind)) break;
    // A second 90-second wait would hold the request open too long: go to the fallback instead.
    if (result.kind === "timeout" || attempt === MAX_PRIMARY_ATTEMPTS - 1) break;
    const wait = retryDelayMs(attempt, result.retryAfterMs, options.random);
    if (wait === null) break;
    await options.sleep(wait);
  }

  if (canUseFallbackModel(failure) && url.includes(PRIMARY_GEMINI_MODEL)) {
    const fallbackUrl = url.replace(PRIMARY_GEMINI_MODEL, FALLBACK_GEMINI_MODEL);
    const result = await attemptOnce(fallbackUrl, init, options);
    if (result.ok) {
      console.warn(`Gemini fallback model ${FALLBACK_GEMINI_MODEL} answered after primary failure (${failure}).`);
      return result.response;
    }
    // Report a wrong key from the fallback; otherwise keep the primary model's reason.
    if (result.kind === "invalid_key") failure = "invalid_key";
  }

  throw new GeminiRequestError(failure);
}
