import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiErrorMessage } from "@/lib/ai-errors";
const mocks = vi.hoisted(() => ({ ask: vi.fn(), save: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/auth.functions", () => ({ supabaseAuthClientMiddleware: {} }));
vi.mock("@/lib/academic-ai.server", () => ({ askAcademicGemini: mocks.ask, base64ToBytes: vi.fn(), extractDocxText: vi.fn() }));
vi.mock("@/lib/visual-images.server", () => ({ resolveImageRequest: vi.fn() }));
import { getUnderstandingAnalysis, getSlideConnection } from "@/lib/academic.functions";
import { continueAfterPause, resetAiPause } from "@/lib/ai-pause";

type Invocation = (input: { data: Record<string, unknown>; context: { userId: string; supabase: unknown } }) => Promise<unknown>;
function context() {
  const values: Record<string, unknown> = {
    lectures: [{ id: "lecture", title: "Economics", transcript: "Demand changes when prices change.", duration: 600 }],
    practice_progress: [{ lecture_id: "lecture", term: "Demand", attempts: 2, correct_answers: 1, needs_review: true }],
    lecture_practice_sessions: [], exam_sessions: [], courses: [],
    presentations: [{ id: "presentation", file_name: "Week 1.pdf", extracted_text: "Slide 1\nQuantum mechanics wave equation" }],
    understanding_analyses: [], slide_connections: [],
  };
  return { userId: "owner", supabase: { from: (table: string) => {
    const items = values[table];
    const query = { select: () => query, eq: () => query, upsert: mocks.save,
      maybeSingle: async () => ({ data: Array.isArray(items) ? items[0] ?? null : null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: items, error: null }).then(resolve),
    };
    return query;
  } } };
}
beforeEach(() => { vi.clearAllMocks(); resetAiPause(); mocks.save.mockResolvedValue({ error: null }); });
describe("study AI failures are not cached as complete results", () => {
  it.each([["Understanding Gaps", getUnderstandingAnalysis], ["Slide Connections", getSlideConnection]])("propagates a TPM pause and saves only after successful continuation: %s", async (label, fn) => {
    const run = fn as unknown as Invocation;
    const input = { data: { refresh: true, lectureId: "lecture", presentationId: "presentation" }, context: context() };
    const limit = new Error(aiErrorMessage("rate_limited", 7000));
    mocks.ask.mockRejectedValueOnce(limit);
    await expect(run(input)).rejects.toBe(limit);
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.ask.mockRejectedValueOnce(limit).mockResolvedValueOnce({ overview: "Review demand", topics: [{ name: "Economics", explanation: "One of two correct", recommendation: "Review Demand" }], matches: [{ slideNumber: 1, segmentIndex: 0 }] });
    const waits: number[] = [];
    let time = 1000000;
    await expect(continueAfterPause(() => run(input), { label, sleep: async (ms) => { waits.push(ms); time += ms; }, now: () => time, random: () => 0 })).resolves.toBeDefined();
    expect(waits).toEqual([8000]);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.ask).toHaveBeenCalledTimes(3);
  });
});