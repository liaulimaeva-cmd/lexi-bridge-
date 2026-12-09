import { describe, expect, it, vi } from "vitest";
import { aiFailureMessage } from "@/lib/ai-errors";
import {
  MAX_PAUSES_PER_PART,
  PACED_GAP_MS,
  pauseLength,
  retryWhenLimited,
  runMaterialPipeline,
  type PipelineProgress,
  type PreparedMaterials,
  type PreparedSource,
} from "@/lib/exam-pipeline";

function source(index: number, parts: number, extra: Partial<PreparedSource> = {}): PreparedSource {
  return {
    key: `presentation:${index}`,
    kind: "presentation",
    id: `id-${index}`,
    title: `Week ${index}.pptx`,
    tokens: parts * 5000,
    batchCount: parts,
    pendingBatches: Array.from({ length: parts }, (_, part) => part),
    problem: null,
    ...extra,
  };
}

function staged(sources: PreparedSource[]): PreparedMaterials {
  return { mode: "staged", totalTokens: sources.reduce((sum, item) => sum + item.tokens, 0), sources };
}

describe("exam material pipeline", () => {
  it("sends one short presentation straight to question writing", async () => {
    const analyse = vi.fn();
    const result = await runMaterialPipeline({
      prepare: async () => ({ mode: "direct", totalTokens: 900, sources: [source(1, 1, { pendingBatches: [] })] }),
      analyse,
    });
    expect(analyse).not.toHaveBeenCalled();
    expect(result.problems).toEqual([]);
  });

  it.each([5, 10, 20])("analyses every part of %i presentations in small batches", async (count) => {
    const sources = Array.from({ length: count }, (_, index) => source(index + 1, (index % 3) + 1));
    const seen: string[] = [];
    let running = 0;
    let peak = 0;
    const updates: PipelineProgress[] = [];
    await runMaterialPipeline({
      prepare: async () => staged(sources),
      analyse: async (item, part) => {
        running += 1;
        peak = Math.max(peak, running);
        await Promise.resolve();
        seen.push(`${item.key}#${part}`);
        running -= 1;
      },
      onProgress: (progress) => updates.push(progress),
    });
    const expected = sources.flatMap((item) => item.pendingBatches.map((part) => `${item.key}#${part}`));
    expect(seen.sort()).toEqual(expected.sort());
    expect(peak).toBeLessThanOrEqual(2);
    const last = updates[updates.length - 1];
    expect(last?.stage).toBe("writing");
    expect(last?.sourceCount).toBe(count);
    expect(last?.sourcesDone).toBe(count);
    expect(last?.partsDone).toBe(expected.length);
  });

  it("reuses saved analyses and processes only the newly added presentation", async () => {
    const sources = [...Array.from({ length: 9 }, (_, index) => source(index + 1, 2, { pendingBatches: [] })), source(10, 3)];
    const analyse = vi.fn(async (_item: PreparedSource, _part: number) => undefined);
    const updates: PipelineProgress[] = [];
    await runMaterialPipeline({ prepare: async () => staged(sources), analyse, onProgress: (progress) => updates.push(progress) });
    expect(analyse).toHaveBeenCalledTimes(3);
    expect(analyse.mock.calls.every(([item]) => item.key === "presentation:10")).toBe(true);
    expect(updates[updates.length - 1]?.reusedSources).toBe(9);
  });

  it("names a file that cannot be processed and still finishes with the others", async () => {
    const sources = [source(1, 2), source(2, 3), source(3, 1, { problem: "No text could be read from this file.", pendingBatches: [] })];
    const analyse = vi.fn(async (item: PreparedSource) => {
      if (item.key === "presentation:2") throw new Error("No clear study content could be identified in this material.");
    });
    const result = await runMaterialPipeline({ prepare: async () => staged(sources), analyse, concurrency: 1 });
    expect(result.problems).toEqual([
      { title: "Week 3.pptx", reason: "No text could be read from this file." },
      { title: "Week 2.pptx", reason: "No clear study content could be identified in this material." },
    ]);
    // The failed file is not retried part by part, and the unreadable one is never sent.
    expect(analyse.mock.calls.filter(([item]) => item.key === "presentation:2")).toHaveLength(1);
    expect(analyse.mock.calls.some(([item]) => item.key === "presentation:3")).toBe(false);
  });

  it("stops at once when the Gemini key or quota is the problem", async () => {
    const analyse = vi.fn(async () => {
      throw new Error(aiFailureMessage("quota"));
    });
    await expect(
      runMaterialPipeline({ prepare: async () => staged([source(1, 4), source(2, 4)]), analyse, concurrency: 1 }),
    ).rejects.toThrow(aiFailureMessage("quota"));
    expect(analyse).toHaveBeenCalledTimes(1);
  });

  it("fails with the real reason when no selected material could be analysed", async () => {
    await expect(
      runMaterialPipeline({
        prepare: async () => staged([source(1, 1), source(2, 1)]),
        analyse: async () => {
          throw new Error("This file has no readable text.");
        },
      }),
    ).rejects.toThrow("This file has no readable text.");
  });

  it("pauses for a busy Gemini service and, if it stays busy, says so instead of blaming the key", async () => {
    let time = 0;
    const analyse = vi.fn(async () => {
      throw new Error(aiFailureMessage("overloaded"));
    });
    await expect(
      runMaterialPipeline({
        prepare: async () => staged([source(1, 1), source(2, 1)]),
        analyse,
        now: () => time,
        sleep: async (ms) => {
          time += ms;
        },
        random: () => 0,
      }),
    ).rejects.toThrow(aiFailureMessage("overloaded"));
    expect(analyse.mock.calls.length).toBeGreaterThan(2);
  });
});

/** A clock the test controls: sleeping moves time forward at once and is recorded. */
function clock() {
  let time = 1_000_000;
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => time,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      time += ms;
    },
    random: () => 0,
  };
}

describe("pausing and pacing when Gemini limits requests", () => {
  it("pauses for the time Gemini asks, then continues with the same part and finishes every part once", async () => {
    const timing = clock();
    const sources = [source(1, 2), source(2, 2)];
    const saved: string[] = [];
    const updates: PipelineProgress[] = [];
    let limitOnce = true;
    const result = await runMaterialPipeline({
      prepare: async () => staged(sources),
      analyse: async (item, part) => {
        if (item.key === "presentation:1" && part === 1 && limitOnce) {
          limitOnce = false;
          return { status: "limited", waitMs: 30_000 };
        }
        saved.push(`${item.key}#${part}`);
        return { status: "analysed", waitMs: null };
      },
      onProgress: (progress) => updates.push(progress),
      ...timing,
    });
    expect(result.problems).toEqual([]);
    expect(saved.sort()).toEqual(["presentation:1#0", "presentation:1#1", "presentation:2#0", "presentation:2#1"]);
    expect(timing.sleeps[0]).toBe(31_000);
    expect(updates.some((update) => typeof update.waitingUntil === "number")).toBe(true);
    const last = updates[updates.length - 1];
    expect(last?.stage).toBe("writing");
    expect(last?.partsDone).toBe(4);
    expect(last?.waitingUntil).toBeNull();
  });

  it("sends parts one at a time with a gap after the first limit", async () => {
    const timing = clock();
    const starts: number[] = [];
    let running = 0;
    let peakAfterLimit = 0;
    let limited = false;
    await runMaterialPipeline({
      prepare: async () => staged([source(1, 3), source(2, 3)]),
      analyse: async () => {
        running += 1;
        if (limited) {
          peakAfterLimit = Math.max(peakAfterLimit, running);
          starts.push(timing.now());
        }
        await Promise.resolve();
        running -= 1;
        if (!limited) {
          limited = true;
          return { status: "limited", waitMs: 5_000 };
        }
        return { status: "analysed" };
      },
      ...timing,
    });
    expect(peakAfterLimit).toBe(1);
    const gaps = starts.slice(1).map((start, index) => start - (starts[index] ?? 0));
    expect(gaps.length).toBeGreaterThan(3);
    expect(Math.min(...gaps.slice(1))).toBeGreaterThanOrEqual(PACED_GAP_MS);
  });

  it("treats a per-minute limit thrown as an error as a pause, not as a failed file", async () => {
    const timing = clock();
    let first = true;
    const result = await runMaterialPipeline({
      prepare: async () => staged([source(1, 1)]),
      analyse: async () => {
        if (first) {
          first = false;
          throw new Error(aiFailureMessage("rate_limited"));
        }
        return { status: "analysed" };
      },
      ...timing,
    });
    expect(result.problems).toEqual([]);
    expect(timing.sleeps).toHaveLength(1);
  });

  it("stops with a clear message after a bounded number of pauses instead of waiting forever", async () => {
    const timing = clock();
    const analyse = vi.fn(async () => ({ status: "limited", waitMs: 10_000 }));
    await expect(
      runMaterialPipeline({ prepare: async () => staged([source(1, 1)]), analyse, concurrency: 1, ...timing }),
    ).rejects.toThrow(aiFailureMessage("still_limited"));
    expect(analyse).toHaveBeenCalledTimes(MAX_PAUSES_PER_PART + 1);
  });

  it("does not sit through a wait Gemini says will be long", async () => {
    const timing = clock();
    await expect(
      runMaterialPipeline({ prepare: async () => staged([source(1, 1)]), analyse: async () => ({ status: "limited", waitMs: 3_600_000 }), ...timing }),
    ).rejects.toThrow(aiFailureMessage("still_limited"));
    expect(timing.sleeps).toEqual([]);
    expect(pauseLength(3_600_000, 0, () => 0)).toBeNull();
    expect(pauseLength(null, 0, () => 0)).toBe(21_000);
    expect(pauseLength(null, 1, () => 0)).toBe(31_000);
  });

  it("still stops at once when the daily quota is used up", async () => {
    const timing = clock();
    await expect(
      runMaterialPipeline({
        prepare: async () => staged([source(1, 2)]),
        analyse: async () => {
          throw new Error(aiFailureMessage("quota"));
        },
        ...timing,
      }),
    ).rejects.toThrow(aiFailureMessage("quota"));
    expect(timing.sleeps).toEqual([]);
  });

  it("repeats the question-writing stage after a pause, and gives up after two pauses", async () => {
    const timing = clock();
    const waits: (number | null)[] = [];
    let calls = 0;
    const exam = await retryWhenLimited(
      async () => {
        calls += 1;
        if (calls === 1) throw new Error(aiFailureMessage("rate_limited"));
        return "exam";
      },
      { onWait: (until) => waits.push(until), ...timing },
    );
    expect(exam).toBe("exam");
    expect(calls).toBe(2);
    expect(waits).toHaveLength(2);
    expect(waits[1]).toBeNull();

    const always = vi.fn(async () => {
      throw new Error(aiFailureMessage("rate_limited"));
    });
    await expect(retryWhenLimited(always, timing)).rejects.toThrow(aiFailureMessage("rate_limited"));
    expect(always).toHaveBeenCalledTimes(3);

    const quota = vi.fn(async () => {
      throw new Error(aiFailureMessage("quota"));
    });
    await expect(retryWhenLimited(quota, timing)).rejects.toThrow(aiFailureMessage("quota"));
    expect(quota).toHaveBeenCalledTimes(1);
  });
});
