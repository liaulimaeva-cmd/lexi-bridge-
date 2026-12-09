import { describe, expect, it, vi } from "vitest";
import {
  FALLBACK_GEMINI_MODEL,
  PRIMARY_GEMINI_MODEL,
  aiFailureKindFromMessage,
  aiFailureMessage,
  aiProgressHint,
  classifyGeminiFailure,
  isTemporaryFailure,
  parseRetryAfterMs,
  retryDelayMs,
} from "@/lib/ai-errors";
import { GeminiRequestError, geminiFetch } from "@/lib/gemini-client.server";

const url = `https://generativelanguage.googleapis.com/v1beta/models/${PRIMARY_GEMINI_MODEL}:generateContent`;
const ok = () => new Response(JSON.stringify({ candidates: [] }), { status: 200 });
const fail = (status: number, body = "", headers: Record<string, string> = {}) => new Response(body, { status, headers });
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

function run(responses: (Response | Error)[]) {
  const calls: string[] = [];
  const sleeps: number[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra request");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  const promise = geminiFetch(url, { method: "POST" }, { fetchImpl, sleep: async (ms) => { sleeps.push(ms); }, random: () => 0 });
  return { promise, calls, sleeps };
}

describe("Gemini failure classification", () => {
  it("tells temporary overload, rate limits, quota, bad keys and bad input apart", () => {
    expect(classifyGeminiFailure(503)).toBe("overloaded");
    expect(classifyGeminiFailure(429, '{"error":{"status":"RESOURCE_EXHAUSTED"}}')).toBe("rate_limited");
    expect(classifyGeminiFailure(429, "Quota exceeded for metric: generate_content_free_tier_requests, limit per day")).toBe("quota");
    expect(classifyGeminiFailure(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}')).toBe("invalid_key");
    expect(classifyGeminiFailure(401)).toBe("invalid_key");
    expect(classifyGeminiFailure(403, "Generative Language API has not been used in project 123456789 before or it is disabled")).toBe("permission");
    expect(classifyGeminiFailure(403, "API key expired. Please renew the API key.")).toBe("invalid_key");
    expect(classifyGeminiFailure(400, "Request payload size exceeds the limit")).toBe("invalid_input");
    expect(classifyGeminiFailure(404)).toBe("model_unavailable");
    expect(classifyGeminiFailure(504)).toBe("timeout");
  });

  it("retries only temporary failures", () => {
    expect(isTemporaryFailure("overloaded")).toBe(true);
    expect(isTemporaryFailure("rate_limited")).toBe(true);
    expect(isTemporaryFailure("network")).toBe(true);
    expect(isTemporaryFailure("invalid_key")).toBe(false);
    expect(isTemporaryFailure("quota")).toBe(false);
    expect(isTemporaryFailure("invalid_input")).toBe(false);
  });

  it("gives each failure its own message", () => {
    const kinds = ["overloaded", "rate_limited", "quota", "invalid_key", "permission", "keys_exhausted", "network", "timeout", "invalid_input"] as const;
    const texts = kinds.map(aiFailureMessage);
    expect(new Set(texts).size).toBe(kinds.length);
    for (const kind of kinds) expect(aiFailureKindFromMessage(aiFailureMessage(kind))).toBe(kind);
    expect(aiFailureKindFromMessage("Please select at least one question type.")).toBeNull();
  });
});

describe("Retry timing", () => {
  it("backs off exponentially", () => {
    expect(retryDelayMs(0, null, () => 0)).toBe(1000);
    expect(retryDelayMs(1, null, () => 0)).toBe(2000);
    expect(retryDelayMs(2, null, () => 0)).toBe(4000);
    expect(retryDelayMs(10, null, () => 0)).toBe(8000);
  });

  it("respects Retry-After and refuses waits that are too long", () => {
    expect(parseRetryAfterMs("7")).toBe(7000);
    expect(parseRetryAfterMs(null, '{"details":[{"retryDelay":"3s"}]}')).toBe(3000);
    expect(parseRetryAfterMs(null, "")).toBeNull();
    expect(retryDelayMs(0, 7000)).toBe(7250);
    expect(retryDelayMs(0, 60_000)).toBeNull();
  });

  it("explains long waits honestly", () => {
    expect(aiProgressHint(2)).toBe("Working on it…");
    expect(aiProgressHint(40)).toMatch(/retries automatically/);
  });
});

describe("geminiFetch", () => {
  it("retries a temporary overload and then succeeds", async () => {
    quiet();
    const { promise, calls, sleeps } = run([fail(503), fail(503), ok()]);
    expect((await promise).ok).toBe(true);
    expect(calls).toHaveLength(3);
    expect(sleeps).toEqual([1000, 2000]);
  });

  it("waits the time Gemini asks for", async () => {
    quiet();
    const { promise, sleeps } = run([fail(429, "", { "retry-after": "4" }), ok()]);
    await promise;
    expect(sleeps).toEqual([4250]);
  });

  it("never retries an invalid key and says so", async () => {
    quiet();
    const { promise, calls } = run([fail(400, "API_KEY_INVALID")]);
    await expect(promise).rejects.toThrow(aiFailureMessage("invalid_key"));
    expect(calls).toHaveLength(1);
  });

  it("never retries invalid input", async () => {
    quiet();
    const { promise, calls } = run([fail(400, "payload too large")]);
    await expect(promise).rejects.toThrow(aiFailureMessage("invalid_input"));
    expect(calls).toHaveLength(1);
  });

  it("stops after three attempts, tries the fallback model once, then reports overload", async () => {
    quiet();
    const { promise, calls } = run([fail(503), fail(503), fail(503), fail(503)]);
    await expect(promise).rejects.toBeInstanceOf(GeminiRequestError);
    expect(calls).toHaveLength(4);
    expect(calls[3]).toContain(FALLBACK_GEMINI_MODEL);
    await expect(promise).rejects.toThrow(aiFailureMessage("overloaded"));
  });

  it("uses the fallback model when the primary stays unavailable", async () => {
    quiet();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { promise, calls } = run([fail(503), fail(503), fail(503), ok()]);
    expect((await promise).ok).toBe(true);
    expect(calls[3]).toContain(FALLBACK_GEMINI_MODEL);
  });

  it("goes straight to the fallback when quota is exhausted, and reports quota if that fails too", async () => {
    quiet();
    const { promise, calls, sleeps } = run([fail(429, "limit per day"), fail(429, "limit per day")]);
    await expect(promise).rejects.toThrow(aiFailureMessage("quota"));
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([]);
  });

  it("reports a connection problem after retrying network errors", async () => {
    quiet();
    const { promise } = run([new TypeError("fetch failed"), new TypeError("fetch failed"), new TypeError("fetch failed"), new TypeError("fetch failed")]);
    await expect(promise).rejects.toThrow(aiFailureMessage("network"));
  });
});
