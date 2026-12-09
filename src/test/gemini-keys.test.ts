import { describe, expect, it, vi } from "vitest";
import { aiFailureMessage, FALLBACK_GEMINI_MODEL } from "@/lib/ai-errors";
import { GEMINI_KEYS_OFF, GeminiRequestError, geminiFetchWithKeys, type GeminiKeyPool, type KeyPatch, type PoolKey } from "@/lib/gemini-client.server";
import {
  MAX_KEYS_PER_REQUEST,
  QUOTA_REST_MS,
  decideFailure,
  detectProject,
  displayStatus,
  maskKey,
  orderCandidates,
  projectGroup,
  sharedQuotaWith,
} from "@/lib/gemini-keys";
import { runMaterialPipeline, type PreparedSource } from "@/lib/exam-pipeline";

const URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent";
const T0 = Date.parse("2026-12-09T03:00:00Z");

function key(id: string, extra: Partial<PoolKey> = {}): PoolKey {
  return {
    id,
    label: id,
    secret: `secret-${id}`,
    projectLabel: "",
    detectedProject: "",
    isPrimary: false,
    enabled: true,
    status: "ok",
    unavailableUntil: null,
    position: 0,
    createdAt: "2026-12-01T00:00:00Z",
    lastSuccessAt: null,
    ...extra,
  };
}

/** A student's saved keys plus what Google would answer for each key. Every request builds a fresh pool, as the server does. */
function account(keys: PoolKey[], failover = true) {
  const store = new Map(keys.map((item) => [item.id, { ...item }]));
  const saved: { id: string; patch: KeyPatch }[] = [];
  const answers = new Map<string, (url: string) => Response>();
  const calls: { secret: string; url: string }[] = [];
  let now = T0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const secret = new Headers(init?.headers).get("x-goog-api-key") ?? "";
    calls.push({ secret, url: String(input) });
    const answer = answers.get(secret);
    return answer ? answer(String(input)) : new Response('{"candidates":[]}', { status: 200 });
  }) as typeof fetch;
  const pool = (): GeminiKeyPool => ({
    keys: [...store.values()].map((item) => ({ ...item })),
    failover,
    now: () => now,
    save: async (id, patch) => {
      saved.push({ id, patch });
      const row = store.get(id);
      if (!row) return;
      if (patch.status) row.status = patch.status;
      if (patch.unavailable_until !== undefined) row.unavailableUntil = patch.unavailable_until;
      if (patch.last_success_at) row.lastSuccessAt = patch.last_success_at;
      if (patch.detected_project) row.detectedProject = patch.detected_project;
    },
  });
  return {
    store,
    saved,
    calls,
    pool,
    advance: (ms: number) => { now += ms; },
    answer: (id: string, respond: (url: string) => Response) => answers.set(`secret-${id}`, respond),
    request: (shared?: GeminiKeyPool) => geminiFetchWithKeys(shared ?? pool(), URL, { method: "POST", headers: { "Content-Type": "application/json" } }, { fetchImpl, sleep: async () => undefined, random: () => 0 }),
    used: () => calls.map((call) => call.secret.replace("secret-", "")),
  };
}

const quota = () => new Response("Quota exceeded for metric generate_content_free_tier_requests, limit per day", { status: 429 });
const rate = () => new Response('{"error":{"status":"RESOURCE_EXHAUSTED","message":"Requests per minute exceeded"}}', { status: 429 });
const invalid = () => new Response('{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}', { status: 400 });
const quiet = () => { vi.spyOn(console, "error").mockImplementation(() => undefined); vi.spyOn(console, "warn").mockImplementation(() => undefined); };

describe("key order", () => {
  it("uses the primary key first, then the others in order", () => {
    const keys = [key("b", { position: 1 }), key("c", { position: 2, isPrimary: true }), key("a", { position: 0 })];
    expect(orderCandidates(keys, true, T0).map((item) => item.id)).toEqual(["c", "a", "b"]);
  });

  it("uses only the primary key when automatic switching is off", () => {
    const keys = [key("a", { isPrimary: true, status: "quota_exhausted", unavailableUntil: new Date(T0 + 1000).toISOString() }), key("b", { position: 1 })];
    expect(orderCandidates(keys, false, T0).map((item) => item.id)).toEqual(["a"]);
  });

  it("skips disabled, rejected and resting keys, and never tries more than the cap", () => {
    const keys = [
      key("off", { enabled: false }),
      key("bad", { status: "invalid" }),
      key("rest", { status: "quota_exhausted", unavailableUntil: new Date(T0 + 60_000).toISOString() }),
      ...Array.from({ length: 8 }, (_, index) => key(`k${index}`, { position: index + 1 })),
    ];
    const order = orderCandidates(keys, true, T0).map((item) => item.id);
    expect(order).toHaveLength(MAX_KEYS_PER_REQUEST);
    expect(order).not.toContain("off");
    expect(order).not.toContain("bad");
    expect(order).not.toContain("rest");
  });

  it("puts a key back in the pool once its rest is over", () => {
    const resting = key("a", { isPrimary: true, status: "quota_exhausted", unavailableUntil: new Date(T0 + QUOTA_REST_MS).toISOString() });
    const keys = [resting, key("b", { position: 1 })];
    expect(orderCandidates(keys, true, T0).map((item) => item.id)).toEqual(["b"]);
    expect(displayStatus(resting, keys, true, T0)).toBe("quota_exhausted");
    expect(orderCandidates(keys, true, T0 + QUOTA_REST_MS + 1).map((item) => item.id)).toEqual(["a", "b"]);
    expect(displayStatus(resting, keys, true, T0 + QUOTA_REST_MS + 1)).toBe("active");
  });
});

describe("which failures switch keys", () => {
  it("switches for limits and rejected keys only", () => {
    expect(decideFailure("quota", null).switchKey).toBe(true);
    expect(decideFailure("rate_limited", null).switchKey).toBe(true);
    expect(decideFailure("invalid_key", null).switchKey).toBe(true);
    expect(decideFailure("permission", null).switchKey).toBe(true);
    for (const kind of ["invalid_input", "overloaded", "network", "timeout", "unknown", "model_unavailable"] as const) {
      expect(decideFailure(kind, null).switchKey).toBe(false);
    }
  });

  it("rests a rate-limited key for the time Google asks, within bounds", () => {
    expect(decideFailure("rate_limited", null).restMs).toBe(60_000);
    expect(decideFailure("rate_limited", 90_000).restMs).toBe(90_000);
    expect(decideFailure("rate_limited", 3_600_000).restMs).toBe(600_000);
  });
});

describe("projects and display", () => {
  it("groups keys by the project Google reports, else by the student's label", () => {
    expect(projectGroup(key("a", { projectLabel: " Study  Project " }))).toBe(projectGroup(key("b", { projectLabel: "study project" })));
    expect(projectGroup(key("a"))).toBeNull();
    expect(detectProject('{"metadata":{"consumer":"projects/123456789012"}}')).toBe("123456789012");
    expect(detectProject("Quota exceeded")).toBe("");
    const a = key("a", { label: "Primary", projectLabel: "Uni" });
    expect(sharedQuotaWith(a, [a, key("b", { label: "Backup 1", projectLabel: "uni" }), key("c", { label: "Backup 2" })])).toEqual(["Backup 1"]);
  });

  it("masks keys and never invents an ending", () => {
    expect(maskKey("x9Qz")).toBe("••••••••x9Qz");
    expect(maskKey("")).toBe("••••••••");
  });
});

describe("automatic failover", () => {
  it("uses one valid key and notes the success", async () => {
    const student = account([key("only", { isPrimary: true })]);
    expect((await student.request()).ok).toBe(true);
    expect(student.used()).toEqual(["only"]);
    expect(student.saved[0]?.patch.last_success_at).toBeTruthy();
  });

  it("moves to the second key when the first has no quota left, and remembers it", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true, projectLabel: "Project A" }), key("second", { position: 1, projectLabel: "Project B" })]);
    student.answer("first", quota);
    expect((await student.request()).ok).toBe(true);
    expect(student.used()).toEqual(["first", "second"]);
    expect(student.store.get("first")?.status).toBe("quota_exhausted");
    // The next request goes straight to the working key: no wasted call on the exhausted one.
    await student.request();
    expect(student.used()).toEqual(["first", "second", "second"]);
  });

  it("moves on from a rate-limited key without retrying it", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", rate);
    expect((await student.request()).ok).toBe(true);
    expect(student.used()).toEqual(["first", "second"]);
    expect(student.store.get("first")?.status).toBe("rate_limited");
  });

  it("marks a rejected key invalid and continues with a valid one", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", invalid);
    expect((await student.request()).ok).toBe(true);
    expect(student.store.get("first")?.status).toBe("invalid");
    await student.request();
    expect(student.used()).toEqual(["first", "second", "second"]);
  });

  it("does not treat a second key from the same project as extra quota", async () => {
    quiet();
    const student = account([
      key("first", { isPrimary: true, projectLabel: "Uni" }),
      key("twin", { position: 1, projectLabel: "uni" }),
      key("other", { position: 2, projectLabel: "Personal" }),
    ]);
    student.answer("first", quota);
    expect((await student.request()).ok).toBe(true);
    expect(student.used()).toEqual(["first", "other"]);
    expect(student.store.get("twin")?.status).toBe("quota_exhausted");
    expect(student.saved.find((entry) => entry.id === "twin")?.patch.last_error).toContain('Shares a Google project with "first"');
  });

  it("learns the project number from Google's error and groups keys by it", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1, detectedProject: "123456789012" })]);
    student.answer("first", () => new Response('{"error":{"message":"Quota exceeded, limit per day","details":[{"metadata":{"consumer":"projects/123456789012"}}]}}', { status: 429 }));
    student.answer("second", quota);
    await expect(student.request()).rejects.toThrow(aiFailureMessage("keys_exhausted"));
    // "second" is in the same project, so it was skipped rather than tried. "first", now the last key, got the fallback model.
    expect(student.used()).toEqual(["first", "first"]);
    expect(student.store.get("first")?.detectedProject).toBe("123456789012");
  });

  it("says so clearly when every key is exhausted, trying each key once", async () => {
    quiet();
    const student = account([key("a", { isPrimary: true }), key("b", { position: 1 }), key("c", { position: 2 })]);
    for (const id of ["a", "b", "c"]) student.answer(id, quota);
    const failure = student.request();
    await expect(failure).rejects.toBeInstanceOf(GeminiRequestError);
    await expect(failure).rejects.toThrow(aiFailureMessage("keys_exhausted"));
    // a, b, then c on the main model and once on the fallback model: bounded, no loop.
    expect(student.used()).toEqual(["a", "b", "c", "c"]);
    expect(student.calls[3]?.url).toContain(FALLBACK_GEMINI_MODEL);
    // While all are resting, a new request tries only the key due back soonest.
    const before = student.calls.length;
    await expect(student.request()).rejects.toThrow(aiFailureMessage("keys_exhausted"));
    expect(student.calls.length - before).toBeLessThanOrEqual(2);
  });

  it("uses a key again after its rest when Google accepts it", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", quota);
    await student.request();
    student.answer("first", () => new Response("{}", { status: 200 }));
    student.advance(QUOTA_REST_MS + 1000);
    await student.request();
    expect(student.used()).toEqual(["first", "second", "first"]);
    expect(student.store.get("first")?.status).toBe("ok");
  });

  it("never switches keys for a request Gemini cannot accept", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", () => new Response("Request payload size exceeds the limit", { status: 400 }));
    await expect(student.request()).rejects.toThrow(aiFailureMessage("invalid_input"));
    expect(student.used()).toEqual(["first"]);
    expect(student.store.get("first")?.status).toBe("ok");
  });

  it("returns a safety refusal as it is, without trying another key", async () => {
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", () => new Response('{"promptFeedback":{"blockReason":"SAFETY"}}', { status: 200 }));
    const response = await student.request();
    expect(await response.text()).toContain("SAFETY");
    expect(student.used()).toEqual(["first"]);
  });

  it("retries an overloaded service on the same key instead of burning other keys", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    student.answer("first", () => new Response("", { status: 503 }));
    await expect(student.request()).rejects.toThrow(aiFailureMessage("overloaded"));
    expect(new Set(student.used())).toEqual(new Set(["first"]));
  });

  it("keeps a single-key student exactly as before: retries, fallback model, then the quota message", async () => {
    quiet();
    const student = account([key("only", { isPrimary: true })]);
    student.answer("only", quota);
    await expect(student.request()).rejects.toThrow(aiFailureMessage("quota"));
    expect(student.calls).toHaveLength(2);
    // The key is still tried on the next request; bookkeeping never locks a student out.
    await expect(student.request()).rejects.toThrow(aiFailureMessage("quota"));
  });

  it("does not switch when automatic switching is off", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })], false);
    student.answer("first", quota);
    await expect(student.request()).rejects.toThrow(aiFailureMessage("quota"));
    expect(new Set(student.used())).toEqual(new Set(["first"]));
  });

  it("explains when every key is switched off", async () => {
    const student = account([key("first", { isPrimary: true, enabled: false })]);
    await expect(student.request()).rejects.toThrow(GEMINI_KEYS_OFF);
    expect(student.calls).toHaveLength(0);
  });

  it("never puts a key in an error message or a saved status", async () => {
    quiet();
    const student = account([key("a", { isPrimary: true }), key("b", { position: 1 })]);
    student.answer("a", invalid);
    student.answer("b", quota);
    const error = await student.request().catch((reason: unknown) => reason);
    expect(String(error)).not.toContain("secret-");
    expect(JSON.stringify(student.saved)).not.toContain("secret-");
  });
});

describe("failover inside longer work", () => {
  it("finishes a mock exam's three Gemini steps when the first key runs out midway", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    // One pool serves the whole exam request: analysis, text questions, visual questions.
    const pool = student.pool();
    await student.request(pool);
    student.answer("first", quota);
    await student.request(pool);
    await student.request(pool);
    expect(student.used()).toEqual(["first", "first", "second", "second"]);
  });

  it("continues a many-part material analysis from the failed part, without redoing finished parts", async () => {
    quiet();
    const student = account([key("first", { isPrimary: true }), key("second", { position: 1 })]);
    const sources: PreparedSource[] = Array.from({ length: 4 }, (_, index) => ({
      key: `presentation:${index}`, kind: "presentation", id: `id-${index}`, title: `Week ${index + 1}.pptx`, tokens: 12000, batchCount: 2, pendingBatches: [0, 1], problem: null,
    }));
    const analysed: string[] = [];
    const result = await runMaterialPipeline({
      prepare: async () => ({ mode: "staged", totalTokens: 48000, sources }),
      concurrency: 1,
      analyse: async (source, part) => {
        if (analysed.length === 3) student.answer("first", quota);
        await student.request();
        analysed.push(`${source.key}#${part}`);
      },
    });
    expect(result.problems).toEqual([]);
    expect(analysed).toHaveLength(8);
    expect(new Set(analysed).size).toBe(8);
    // Three parts on the first key, one failed attempt, then the remaining five parts on the second key.
    expect(student.used()).toEqual(["first", "first", "first", "first", "second", "second", "second", "second", "second"]);
  });
});
