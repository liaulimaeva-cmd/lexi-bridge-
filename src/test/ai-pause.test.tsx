import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aiFailureMessage, aiErrorMessage, aiRetryAfterMs, parseRetryAfterMs } from "@/lib/ai-errors";
import { MAX_AI_PAUSES, continueAfterPause, getAiPause, resetAiPause } from "@/lib/ai-pause";
import { PACED_GAP_MS, completeExamVisuals } from "@/lib/exam-pipeline";
import { addVisualQuestions, appendMissingVisualQuestions } from "@/lib/exam-questions";
import { decideFailure } from "@/lib/gemini-keys";
import { AiPauseNotice } from "@/components/lexi/states";

/** A clock the test controls: sleeping moves time forward at once and is recorded. */
function clock() {
  let time = 1_000_000;
  const sleeps: number[] = [];
  return { sleeps, now: () => time, sleep: async (ms: number) => { sleeps.push(ms); time += ms; }, random: () => 0 };
}
const limited = () => new Error(aiFailureMessage("rate_limited"));

afterEach(() => { cleanup(); resetAiPause(); vi.useRealTimers(); });

describe("pause-and-continue for single Gemini requests", () => {
  it("pauses on a per-minute limit, repeats the same request and returns its answer", async () => {
    const timing = clock();
    const run = vi.fn().mockRejectedValueOnce(limited()).mockResolvedValueOnce("notes");
    await expect(continueAfterPause(run, timing)).resolves.toBe("notes");
    expect(run).toHaveBeenCalledTimes(2);
    expect(timing.sleeps).toEqual([21_000]);
    expect(getAiPause()).toBeNull();
  });

  it("also pauses when Gemini is busy", async () => {
    const timing = clock();
    const run = vi.fn().mockRejectedValueOnce(new Error(aiFailureMessage("overloaded"))).mockResolvedValueOnce("ok");
    await expect(continueAfterPause(run, timing)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("never pauses for a used-up quota, a rejected key or an ordinary error", async () => {
    for (const message of [aiFailureMessage("quota"), aiFailureMessage("invalid_key"), aiFailureMessage("keys_exhausted"), "Lecture not found."]) {
      const timing = clock();
      const run = vi.fn().mockRejectedValue(new Error(message));
      await expect(continueAfterPause(run, timing)).rejects.toThrow(message);
      expect(run).toHaveBeenCalledTimes(1);
      expect(timing.sleeps).toEqual([]);
    }
  });

  it("gives up with the real reason after a bounded number of pauses", async () => {
    const timing = clock();
    const run = vi.fn().mockRejectedValue(limited());
    await expect(continueAfterPause(run, timing)).rejects.toThrow(aiFailureMessage("rate_limited"));
    expect(run).toHaveBeenCalledTimes(MAX_AI_PAUSES + 1);
    // Growing pauses that together outlast a per-minute limit.
    expect(timing.sleeps[0]).toBeLessThan(timing.sleeps[1] ?? 0);
    expect(timing.sleeps.reduce((total, ms) => total + ms, 0)).toBeGreaterThan(60_000);
  });

  it("spaces out the following requests after a limit, so several scanned PDFs are not sent back to back", async () => {
    const timing = clock();
    const starts: number[] = [];
    const upload = vi.fn(async () => { starts.push(timing.now()); });
    upload.mockImplementationOnce(async () => { starts.push(timing.now()); throw limited(); });
    for (const file of ["a.pdf", "b.pdf", "c.pdf"]) await continueAfterPause(upload, { ...timing, label: file });
    expect(upload).toHaveBeenCalledTimes(4);
    // a (limited), a again after the pause, then b and c each a gap later.
    expect((starts[2] ?? 0) - (starts[1] ?? 0)).toBe(PACED_GAP_MS);
    expect((starts[3] ?? 0) - (starts[2] ?? 0)).toBe(PACED_GAP_MS);
  });

  it("does not slow requests down when no limit was met", async () => {
    const timing = clock();
    await continueAfterPause(async () => 1, timing);
    await continueAfterPause(async () => 2, timing);
    expect(timing.sleeps).toEqual([]);
  });

  it("shows what is waiting and a countdown while paused, and clears it afterwards", async () => {
    vi.useFakeTimers();
    render(<AiPauseNotice />);
    expect(screen.queryByRole("status")).toBeNull();
    const run = vi.fn().mockRejectedValueOnce(limited()).mockResolvedValueOnce("done");
    let result = "";
    const pending = continueAfterPause<string>(run, { label: "Your notes", random: () => 0 }).then((value) => { result = value; });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByRole("status")).toHaveTextContent("Gemini asked for a short pause");
    expect(screen.getByRole("status")).toHaveTextContent("Your notes continues automatically in 20 s");
    await act(async () => { await vi.advanceTimersByTimeAsync(21_000); });
    await pending;
    expect(result).toBe("done");
    expect(screen.queryByRole("status")).toBeNull();
  });
});

type Q = { question: string; visual?: { kind: "bar" } };
const text = (n: number): Q => ({ question: `Text ${n}` });
const visual = (n: number): Q => ({ question: `Visual ${n}`, visual: { kind: "bar" } });
const retry = (count: number, waitMs: number | null = 12_000) => ({ blueprint: { topics: ["a"] }, lectureLanguage: "English", count, waitMs });
const add = (current: Q[], extra: Q[]) => [...current, ...extra];

describe("visual questions after a pause", () => {
  it("does nothing when the visual step was not limited", async () => {
    const ask = vi.fn();
    const result = await completeExamVisuals({ questions: [text(1)], retry: null, ask, add, ...clock() });
    expect(ask).not.toHaveBeenCalled();
    expect(result).toEqual({ questions: [text(1)], missing: 0, notice: null, retry: null });
  });

  it("waits as long as Gemini asked, then asks only for the missing visual questions", async () => {
    const timing = clock();
    const waits: (number | null)[] = [];
    const ask = vi.fn(async () => ({ questions: [visual(1), visual(2)], visualRetry: null }));
    const result = await completeExamVisuals({ questions: [text(1), text(2)], retry: retry(2), ask, add, onWait: (until) => waits.push(until), ...timing });
    expect(timing.sleeps).toEqual([13_000]);
    expect(ask).toHaveBeenCalledWith({ blueprint: { topics: ["a"] }, lectureLanguage: "English", count: 2, avoid: ["Text 1", "Text 2"] });
    expect(result.questions.map((question) => question.question)).toEqual(["Text 1", "Text 2", "Visual 1", "Visual 2"]);
    expect(result.missing).toBe(0);
    expect(waits).toEqual([1_013_000, null]);
  });

  it("asks again for photo questions that could not be checked, and avoids the visuals it already has", async () => {
    const ask = vi.fn()
      .mockResolvedValueOnce({ questions: [visual(1)], visualRetry: retry(1, null) })
      .mockResolvedValueOnce({ questions: [visual(2)], visualRetry: null });
    const result = await completeExamVisuals({ questions: [text(1)], retry: retry(2), ask, add, ...clock() });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[1]?.[0]).toMatchObject({ count: 1, avoid: ["Text 1", "Visual 1"] });
    expect(result.questions).toHaveLength(3);
    expect(result.missing).toBe(0);
  });

  it("keeps the text exam and reports what is missing when the limit does not clear", async () => {
    const ask = vi.fn().mockRejectedValue(limited());
    const result = await completeExamVisuals({ questions: [text(1), text(2)], retry: retry(2), ask, add, ...clock() });
    expect(ask).toHaveBeenCalledTimes(2);
    expect(result.questions).toEqual([text(1), text(2)]);
    expect(result.missing).toBe(2);
    expect(result.retry?.count).toBe(2);
    expect(result.notice).toBe(aiFailureMessage("rate_limited"));
  });

  it("stops asking when the failure is not a short limit", async () => {
    const ask = vi.fn().mockRejectedValue(new Error(aiFailureMessage("quota")));
    const result = await completeExamVisuals({ questions: [text(1)], retry: retry(1), ask, add, ...clock() });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(result.missing).toBe(1);
  });

  it("does not wait at all when Gemini asks for longer than a short pause", async () => {
    const timing = clock();
    const ask = vi.fn();
    const result = await completeExamVisuals({ questions: [text(1)], retry: retry(1, 10 * 60_000), ask, add, ...timing });
    expect(ask).not.toHaveBeenCalled();
    expect(timing.sleeps).toEqual([]);
    expect(result.missing).toBe(1);
  });

  it("adds late visual questions without rewriting the questions already written", () => {
    const base = { type: "short_answer" as const, options: [], correctAnswer: "x", acceptedAnswers: [], explanation: "because" };
    const bar = { kind: "bar" as const, title: "t", labels: ["A", "B"], values: [1, 2], xLabel: "", yLabel: "", caption: "" };
    const written = [1, 2, 3, 4].map((n) => ({ ...base, question: `Text ${n}` }));
    const merged = addVisualQuestions(written, [{ ...base, question: "Visual 1", visual: bar }], 4);
    expect(merged).toHaveLength(4);
    expect(merged.filter((question) => question.visual)).toHaveLength(1);
    for (const question of merged.filter((item) => !item.visual)) expect(written).toContainEqual(question);
    expect(addVisualQuestions(written, [], 4)).toBe(written);
  });
});

describe("how long a rate-limited key rests", () => {
  it("rests as long as Google asked instead of a full minute", () => {
    expect(decideFailure("rate_limited", 7_000).restMs).toBe(8_000);
    expect(decideFailure("rate_limited", 0).restMs).toBe(5_000);
    expect(decideFailure("rate_limited", null).restMs).toBe(60_000);
    expect(decideFailure("rate_limited", 3_600_000).restMs).toBe(600_000);
  });
});


describe("final reliability preservation", () => {
  it("does not count a duplicate completed visual as a newly completed missing question", async () => {
    const completed = [text(1), visual(1)];
    const result = await completeExamVisuals({ questions: completed, retry: retry(1), ask: vi.fn().mockResolvedValue({ questions: [visual(1)], visualRetry: null }), add: appendMissingVisualQuestions, maxRounds: 1, ...clock() });
    expect(result.questions).toEqual(completed);
    expect(result.missing).toBe(1);
    expect(result.retry?.count).toBe(1);
  });
  it("honours Google's RetryInfo after the error crosses RPC as text", async () => {
    const delay = parseRetryAfterMs(null, '{"retryDelay":"7.5s"}');
    const error = new Error(aiErrorMessage("rate_limited", delay));
    expect(aiRetryAfterMs(error)).toBe(7500);
    const timing = clock();
    const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue("complete");
    await expect(continueAfterPause(run, timing)).resolves.toBe("complete");
    expect(timing.sleeps).toEqual([8500]);
  });

  it("uses fallback waits only when Google gives no retry delay", () => {
    expect(aiRetryAfterMs(limited())).toBeNull();
    expect(parseRetryAfterMs(null, '{"retryDelay":{"seconds":"12","nanos":500000000}}')).toBe(12500);
  });

  it("does not replay a request earlier than an excessive Google wait", async () => {
    const timing = clock();
    const run = vi.fn().mockRejectedValue(new Error(aiErrorMessage("rate_limited", 180000)));
    await expect(continueAfterPause(run, timing)).rejects.toThrow();
    expect(run).toHaveBeenCalledTimes(1);
    expect(timing.sleeps).toEqual([]);
  });

  it.each(["Understanding Gaps", "Slide Connections", "Scanned PDF", "Recording terms", "Photo checks"])("pauses %s on TPM and resumes the same work", async (label) => {
    const timing = clock();
    const input = { storedPath: "owner/course/scanned.pdf", pendingSegment: "Demand shifts the equilibrium" };
    const process = vi.fn().mockRejectedValueOnce(new Error(aiErrorMessage("rate_limited", 9000))).mockResolvedValue("done");
    await expect(continueAfterPause(() => process(input), { ...timing, label })).resolves.toBe("done");
    expect(process.mock.calls).toEqual([[input], [input]]);
    expect(timing.sleeps).toEqual([10000]);
  });

  it("keeps completed questions and pending photo checks across a later continuation", async () => {
    const completed = [text(1), visual(1)];
    const pendingQuestionsJson = JSON.stringify([{ question: "Inspect this plant", visual: { kind: "image_request", query: "plant" } }]);
    const first = await completeExamVisuals({ questions: completed, retry: { ...retry(1), pendingQuestionsJson }, ask: vi.fn().mockResolvedValue({ questions: [], visualRetry: { ...retry(1), pendingQuestionsJson } }), add: appendMissingVisualQuestions, maxRounds: 1, ...clock() });
    expect(first.questions[1]).toBe(completed[1]);
    expect(first.retry?.pendingQuestionsJson).toBe(pendingQuestionsJson);
    const ask = vi.fn().mockResolvedValue({ questions: [visual(2)], visualRetry: null });
    const later = await completeExamVisuals({ questions: first.questions, retry: first.retry, ask, add: appendMissingVisualQuestions, ...clock() });
    expect(ask.mock.calls[0]?.[0]).toMatchObject({ pendingQuestionsJson, count: 1, avoid: ["Text 1", "Visual 1"] });
    expect(later.questions.map((q) => q.question)).toEqual(["Text 1", "Visual 1", "Visual 2"]);
    expect(later.questions[0]).toBe(completed[0]);
    expect(later.questions[1]).toBe(completed[1]);
    expect(later.retry).toBeNull();
  });
});
