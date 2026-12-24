import { describe, expect, it } from "vitest";
import { alignExamDraft, examDraftSchema, readDraft, retrySave, storableContinuation, writeDraft, type DraftStore, type ExamDraft } from "@/lib/work-drafts";

function memoryStore(): DraftStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); }, removeItem: (key) => { data.delete(key); } };
}
const draft: ExamDraft = {
  version: 1, id: "", savedAt: 1, questions: [{ type: "short_answer", question: "Q1", correctAnswer: "A", explanation: "E", visual: { kind: "bar" } }, { type: "short_answer", question: "Q2", correctAnswer: "B", explanation: "E" }],
  answers: ["mine"], overrides: [], currentQuestion: 5, deadline: 99, submitted: false, timeExpired: false,
  config: { lectureIds: [], presentationIds: [], courseId: null, topic: "T", difficulty: "medium", language: "English" },
  notes: { visual: "", question: "", coverage: "", sources: [] }, questionContinuation: null, visualContinuation: null,
};

describe("unfinished work kept on the device", () => {
  it("restores an unfinished exam with its answers, deadline and extra question fields, never as submitted", () => {
    const store = memoryStore();
    expect(writeDraft("k", draft, store)).toBe(true);
    const restored = alignExamDraft(readDraft("k", examDraftSchema, store)!);
    expect(restored.submitted).toBe(false);
    expect(restored.answers).toEqual(["mine", ""]);
    expect(restored.overrides).toEqual([false, false]);
    expect(restored.currentQuestion).toBe(1);
    expect(restored.deadline).toBe(99);
    expect(restored.questions[0]).toMatchObject({ visual: { kind: "bar" } });
  });
  it("ignores a damaged draft and reports a refused save", () => {
    const store = memoryStore();
    store.data.set("k", "{not json");
    expect(readDraft("k", examDraftSchema, store)).toBeNull();
    store.data.set("k", JSON.stringify({ ...draft, questions: [] }));
    expect(readDraft("k", examDraftSchema, store)).toBeNull();
    expect(writeDraft("k", draft, { ...store, setItem: () => { throw new Error("QuotaExceededError"); } })).toBe(false);
  });
  it("does not keep a continuation that depends on example images", () => {
    expect(storableContinuation({ request: { exampleImages: [{}] } })).toBeNull();
    expect(storableContinuation({ request: { exampleImages: [] } })).not.toBeNull();
  });
  it("repeats a save only for connection failures", async () => {
    let calls = 0;
    const sleep = async () => undefined;
    await expect(retrySave(async () => { calls += 1; if (calls < 3) throw new Error("Failed to fetch"); return "ok"; }, { sleep })).resolves.toBe("ok");
    expect(calls).toBe(3);
    calls = 0;
    await expect(retrySave(async () => { calls += 1; throw new Error("Please enter a lecture title."); }, { sleep })).rejects.toThrow("title");
    expect(calls).toBe(1);
  });
});
