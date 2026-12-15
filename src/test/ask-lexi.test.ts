import { beforeEach, describe, expect, it } from "vitest";
import {
  LEXI_LIMITS, addLexiMessage, buildLexiRequest, buildLexiSystem, effectiveLexiContext, getLexiState, openLexi, resetLexi,
  setLexiScreen, toLexiTurns, askLexiSchema,
} from "@/lib/ask-lexi";
import { appendNewQuestions, isNearDuplicateQuestion, withoutNearDuplicates } from "@/lib/exam-questions";

describe("mock test question count", () => {
  const q = (question: string) => ({ question });
  it("treats reworded copies as duplicates but keeps different questions", () => {
    expect(isNearDuplicateQuestion("What is opportunity cost?", "what is Opportunity Cost")).toBe(true);
    expect(isNearDuplicateQuestion("Which of these best describes the law of demand in a market?", "Which of these best describes the law of demand in a market economy?")).toBe(true);
    expect(isNearDuplicateQuestion("What is opportunity cost?", "What is marginal cost?")).toBe(false);
  });
  it("adds only the missing questions and keeps the existing ones in place", () => {
    const current = [q("What is scarcity?"), q("Define elasticity of demand.")];
    const merged = appendNewQuestions(current, [q("what is scarcity"), q("Explain a price ceiling."), q("Explain a price floor."), q("What is a subsidy?")], 2);
    expect(merged.map((item) => item.question)).toEqual(["What is scarcity?", "Define elasticity of demand.", "Explain a price ceiling.", "Explain a price floor."]);
    expect(withoutNearDuplicates([q("A b c"), q("a B c")])).toHaveLength(1);
  });
});

describe("Ask Lexi", () => {
  beforeEach(() => resetLexi());
  it("keeps the request within its limits and builds a source-aware prompt in the student's language", () => {
    const request = buildLexiRequest({
      context: { kind: "exam", section: "Mock Test", lecture: "Week 3", guard: "Do not reveal answers." },
      focus: { selection: "opportunity cost" },
      language: "Russian",
      messages: Array.from({ length: 30 }, (_, index) => ({ role: index % 2 ? "lexi" as const : "student" as const, text: `m${index}` })),
      pageText: `${"x ".repeat(6000)} opportunity cost ${"y ".repeat(6000)}`,
    });
    expect(askLexiSchema.safeParse(request).success).toBe(true);
    expect(request.context.material?.length).toBeLessThanOrEqual(LEXI_LIMITS.material);
    expect(request.context.material).toContain("opportunity cost");
    expect(request.messages.length).toBeLessThanOrEqual(LEXI_LIMITS.history + 1);
    const system = buildLexiSystem(request, "Russian");
    expect(system).toContain("Explain in Russian");
    expect(system).toContain("opportunity cost");
    expect(system).toContain("Do not reveal answers.");
    expect(system).toContain("Never say or imply that the professor");
  });
  it("starts history with the student and ends with the student's question", () => {
    expect(toLexiTurns([{ role: "lexi", text: "a" }, { role: "student", text: "b" }, { role: "lexi", text: "c" }, { role: "student", text: "d" }]))
      .toEqual([{ role: "user", text: "b" }, { role: "model", text: "c" }, { role: "user", text: "d" }]);
  });
  it("never carries a conversation into another screen or another item", () => {
    setLexiScreen("/notes", { kind: "notes", section: "AI Notes" });
    openLexi({ selection: "first" });
    addLexiMessage({ role: "student", text: "hi" });
    openLexi();
    expect(getLexiState().messages).toHaveLength(1);
    openLexi({ selection: "second" });
    expect(getLexiState().messages).toHaveLength(0);
    addLexiMessage({ role: "student", text: "again" });
    setLexiScreen("/vocabulary", { kind: "vocabulary", section: "Vocabulary" });
    expect(getLexiState().messages).toHaveLength(0);
    expect(getLexiState().focus).toEqual({});
    expect(effectiveLexiContext(getLexiState()).section).toBe("Vocabulary");
  });
});
