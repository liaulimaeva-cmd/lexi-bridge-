import { describe, expect, it, vi } from "vitest";
import { aiFailureMessage } from "@/lib/ai-errors";
import { runMaterialPipeline, type PipelineProgress, type PreparedMaterials, type PreparedSource } from "@/lib/exam-pipeline";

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
          throw new Error(aiFailureMessage("overloaded"));
        },
      }),
    ).rejects.toThrow(aiFailureMessage("overloaded"));
  });
});
