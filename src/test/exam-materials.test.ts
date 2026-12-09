import { describe, expect, it } from "vitest";
import {
  BATCH_TOKENS,
  DIRECT_MATERIAL_TOKENS,
  KNOWLEDGE_TOKENS,
  MODEL_INPUT_TOKEN_LIMITS,
  PROMPT_OVERHEAD_TOKENS,
  SAFE_REQUEST_TOKENS,
  allocateQuestions,
  blueprintFromKnowledge,
  buildBatches,
  buildKnowledgeBase,
  estimateTokens,
  materialBudgetFor,
  normalizeBatchAnalysis,
  planMaterial,
  renderBatch,
  renderKnowledge,
  resolveSourceRefs,
  splitIntoSections,
  type AnalysedSource,
  type BatchAnalysis,
} from "@/lib/exam-materials";
import { normalizeExamQuestions } from "@/lib/exam-questions";
import { PRIMARY_GEMINI_MODEL } from "@/lib/ai-errors";

const sentence = "Price elasticity of demand measures how strongly the quantity demanded responds to a change in price. ";

function slides(count: number, perSlide = 4): string {
  return Array.from({ length: count }, (_, index) => `Slide ${index + 1}\nTopic ${index + 1} of the course\n${sentence.repeat(perSlide)}Unique idea number ${index + 1}.`).join("\n\n");
}

function analysis(names: string[], overrides: Partial<BatchAnalysis> = {}): BatchAnalysis {
  return {
    language: "English",
    topics: ["Topic"],
    concepts: names.map((name) => ({ name, definition: `${name} is defined here in the material`, details: "", formulas: [], examples: [], refs: ["slide 1"], importance: 2 })),
    facts: [],
    relationships: [],
    grammar: [],
    examTopics: [`Explain ${names[0] ?? "it"}`],
    ...overrides,
  };
}

function course(count: number): AnalysedSource[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `presentation:${index}`,
    kind: "presentation" as const,
    title: `Week ${index + 1}.pptx`,
    batches: [analysis([`Concept ${index + 1}A`, `Concept ${index + 1}B`, "Shared idea"])],
  }));
}

describe("token budgets", () => {
  it("counts Korean text as far more tokens per character than English", () => {
    expect(estimateTokens("a".repeat(350))).toBe(100);
    expect(estimateTokens("가".repeat(100))).toBeGreaterThanOrEqual(110);
  });

  it("keeps every request far inside the model window", () => {
    const smallestWindow = Math.min(...Object.values(MODEL_INPUT_TOKEN_LIMITS));
    expect(SAFE_REQUEST_TOKENS).toBeLessThan(smallestWindow / 10);
    expect(DIRECT_MATERIAL_TOKENS + PROMPT_OVERHEAD_TOKENS).toBeLessThanOrEqual(SAFE_REQUEST_TOKENS);
    expect(KNOWLEDGE_TOKENS + PROMPT_OVERHEAD_TOKENS).toBeLessThanOrEqual(SAFE_REQUEST_TOKENS);
    expect(BATCH_TOKENS + PROMPT_OVERHEAD_TOKENS).toBeLessThanOrEqual(SAFE_REQUEST_TOKENS);
    expect(materialBudgetFor(PRIMARY_GEMINI_MODEL)).toBeGreaterThanOrEqual(KNOWLEDGE_TOKENS);
  });
});

describe("sections and batches", () => {
  it("keeps slide numbers from the file", () => {
    const sections = splitIntoSections(slides(5));
    expect(sections.map((section) => section.ref)).toEqual(["slide 1", "slide 2", "slide 3", "slide 4", "slide 5"]);
    expect(sections[2]?.text).toContain("Unique idea number 3.");
  });

  it("removes headers repeated on most slides and exact duplicate slides", () => {
    const text = Array.from({ length: 6 }, (_, index) => `Slide ${index + 1}\nECON 101 — Prof. Kim\nIdea number ${index + 1} explained in enough words to matter here.`).join("\n\n")
      + "\n\nSlide 7\nIdea number 1 explained in enough words to matter here.\nECON 101 — Prof. Kim";
    const sections = splitIntoSections(text);
    expect(sections.filter((section) => section.text.includes("ECON 101")).length).toBe(1);
    expect(sections.filter((section) => section.text.includes("Idea number 1 ")).length).toBe(1);
  });

  it("keeps a definition with the lead-in before it and never cuts a sentence", () => {
    const long = Array.from({ length: 900 }, (_, index) => `Paragraph ${index} explains a complete thought about market equilibrium.`).join("\n\n")
      + "\n\nDefinition:\n\nElasticity is the responsiveness of demand to price.";
    const sections = splitIntoSections(long);
    expect(sections.length).toBeGreaterThan(1);
    const withLead = sections.find((section) => section.text.includes("Definition:"));
    expect(withLead?.text).toContain("Elasticity is the responsiveness of demand to price.");
    for (const section of sections) expect(section.text.trim()).toMatch(/[.:]$/);
  });

  it("splits a very large file into several batches without losing any text", () => {
    const text = slides(400, 6);
    const plan = planMaterial(text, "presentation");
    expect(plan.problem).toBeNull();
    expect(plan.batches.length).toBeGreaterThan(5);
    for (const batch of plan.batches) expect(batch.tokens).toBeLessThanOrEqual(BATCH_TOKENS);
    const joined = plan.batches.map(renderBatch).join("\n");
    for (let index = 1; index <= 400; index += 1) expect(joined).toContain(`Unique idea number ${index}.`);
  });

  it("splits one enormous paragraph at sentence ends", () => {
    const sections = splitIntoSections(sentence.repeat(1500));
    expect(sections.length).toBeGreaterThan(1);
    for (const section of sections) {
      expect(section.tokens).toBeLessThanOrEqual(BATCH_TOKENS * 1.4);
      expect(section.text.endsWith("price.")).toBe(true);
    }
  });

  it("keeps formulas and table rows", () => {
    const text = `Slide 1\nElasticity\nEd = (%ΔQ) / (%ΔP)\n| Price | Quantity |\n| 10 | 100 |\n| 20 | 60 |\n${sentence}`;
    const joined = buildBatches(splitIntoSections(text)).map(renderBatch).join("\n");
    expect(joined).toContain("Ed = (%ΔQ) / (%ΔP)");
    expect(joined).toContain("| 20 | 60 |");
  });

  it("names the reason when a file cannot be read", () => {
    expect(planMaterial("", "presentation").problem).toMatch(/No text could be read/);
    expect(planMaterial(null, "lecture").problem).toMatch(/no transcript/);
    expect(planMaterial("�□▯ ".repeat(400) + "abc", "presentation").problem).toBeTruthy();
  });

  it("changes the signature only when the text changes", () => {
    const first = planMaterial(slides(3), "presentation").signature;
    expect(planMaterial(slides(3), "presentation").signature).toBe(first);
    expect(planMaterial(`${slides(3)} One more sentence was added to the file.`, "presentation").signature).not.toBe(first);
  });
});

describe("batch analysis grounding", () => {
  const batch = buildBatches(splitIntoSections(`Slide 4\nOpportunity cost is the value of the next best alternative given up.\n\nSlide 5\nScarcity forces choices between competing uses.`))[0];

  it("keeps supported concepts and drops invented ones and foreign references", () => {
    const result = normalizeBatchAnalysis(
      {
        language: "English",
        concepts: [
          { name: "Opportunity cost", definition: "Value of the next best alternative", refs: ["slide 4", "slide 99"], importance: 3, evidence: "" },
          { name: "Quantum tunnelling", definition: "Not in the material", refs: ["slide 4"], evidence: "particles pass through barriers" },
        ],
      },
      batch,
    );
    expect(result?.concepts.map((concept) => concept.name)).toEqual(["Opportunity cost"]);
    expect(result?.concepts[0]?.refs).toEqual(["slide 4"]);
  });

  it("rejects an analysis with nothing the material supports", () => {
    expect(normalizeBatchAnalysis({ concepts: [{ name: "Photosynthesis", definition: "x", evidence: "" }] }, batch)).toBeNull();
    expect(normalizeBatchAnalysis("not an object", batch)).toBeNull();
  });
});

describe("course knowledge base", () => {
  it("merges a concept repeated across lectures and remembers every source and slide", () => {
    const base = buildKnowledgeBase(course(3));
    const shared = base.concepts.filter((concept) => concept.name === "Shared idea");
    expect(shared).toHaveLength(1);
    expect(shared[0]?.sources.map((source) => source.label)).toEqual(["S1", "S2", "S3"]);
    expect(base.concepts).toHaveLength(7);
    expect(base.connections.some((line) => line.includes("Shared idea") && line.includes("S1") && line.includes("S3"))).toBe(true);
  });

  it("keeps explanations that really differ between sources", () => {
    const base = buildKnowledgeBase([
      { key: "a", kind: "lecture", title: "Lecture 1", batches: [analysis(["Utility"], { concepts: [{ name: "Utility", definition: "Satisfaction a consumer gets from a good", details: "", formulas: [], examples: [], refs: ["section 1"], importance: 3 }] })] },
      { key: "b", kind: "presentation", title: "Week 5.pdf", batches: [analysis(["Utility"], { concepts: [{ name: "utility", definition: "A public service such as water or electricity provision", details: "", formulas: ["U = f(x)"], examples: [], refs: ["slide 2"], importance: 2 }] })] },
    ]);
    expect(base.concepts).toHaveLength(1);
    expect(base.concepts[0]?.variants).toHaveLength(2);
    const text = renderKnowledge(base).text;
    expect(text).toContain("Satisfaction a consumer gets");
    expect(text).toContain("explains it differently: A public service");
    expect(text).toContain("U = f(x)");
  });

  it("gives every one of twenty sources a place in the exam material and the questions", () => {
    const base = buildKnowledgeBase(course(20));
    const rendered = renderKnowledge(base);
    for (let index = 1; index <= 20; index += 1) {
      expect(rendered.text).toContain(`Week ${index}.pptx`);
      expect(rendered.text).toContain(`Concept ${index}A`);
    }
    expect(estimateTokens(rendered.text)).toBeLessThanOrEqual(KNOWLEDGE_TOKENS);
    const plan = allocateQuestions(base, 20);
    expect(plan.every((entry) => entry.count === 1)).toBe(true);
    const targets = blueprintFromKnowledge(base).vocabulary.map((item) => item.item);
    expect(targets).toContain("Concept 20A");
  });

  it("stays inside the budget with huge courses, serves the last source too, and counts what did not fit", () => {
    const big: AnalysedSource[] = Array.from({ length: 20 }, (_, index) => ({
      key: `p${index}`,
      kind: "presentation" as const,
      title: `Deck ${index + 1}`,
      batches: Array.from({ length: 6 }, (_, part) =>
        analysis(Array.from({ length: 40 }, (_, item) => `Term d${index + 1}p${part}i${item}`), {
          concepts: Array.from({ length: 40 }, (_, item) => ({ name: `Term d${index + 1}p${part}i${item}`, definition: sentence.repeat(2), details: "", formulas: [], examples: [], refs: ["slide 1"], importance: item < 3 ? 3 : 1 })),
        }),
      ),
    }));
    const base = buildKnowledgeBase(big);
    const rendered = renderKnowledge(base);
    expect(estimateTokens(rendered.text)).toBeLessThanOrEqual(KNOWLEDGE_TOKENS * 1.02);
    expect(rendered.omittedConcepts).toBeGreaterThan(0);
    expect(rendered.includedConcepts + rendered.omittedConcepts).toBe(base.concepts.length);
    expect(rendered.text).toContain("Term d20p0i0");
    expect(rendered.text).toContain("Term d1p0i0 ");
  });

  it("shares questions by weight and never exceeds the requested count", () => {
    const base = buildKnowledgeBase([
      { key: "a", kind: "presentation", title: "Long", batches: [analysis(Array.from({ length: 30 }, (_, index) => `L${index}`))] },
      { key: "b", kind: "presentation", title: "Short", batches: [analysis(["S only"])] },
    ]);
    const plan = allocateQuestions(base, 10);
    expect(plan.reduce((sum, entry) => sum + entry.count, 0)).toBe(10);
    expect(plan[0]?.count ?? 0).toBeGreaterThan(plan[1]?.count ?? 0);
    expect(plan[1]?.count ?? 0).toBeGreaterThanOrEqual(1);
    const few = allocateQuestions(buildKnowledgeBase(course(8)), 5);
    expect(few.reduce((sum, entry) => sum + entry.count, 0)).toBe(5);
  });
});

describe("question source references", () => {
  const titles = { S1: "Week 1.pptx", S2: "Lecture 2" };

  it("turns labels into titles and drops unknown sources", () => {
    expect(resolveSourceRefs(["S1 slide 3", "[S2] section 4", "S9 slide 1", "the internet"], titles)).toEqual(["Week 1.pptx — slide 3", "Lecture 2 — section 4"]);
  });

  it("keeps references on questions only when the exam knows its sources", () => {
    const raw = [{ type: "short_answer", question: "What is utility?", correctAnswer: "Satisfaction", explanation: "Defined in week 1.", sources: ["S1 slide 3"] }];
    expect(normalizeExamQuestions(raw, ["short_answer"], { sourceTitles: titles })[0]?.sourceRefs).toEqual(["Week 1.pptx — slide 3"]);
    expect(normalizeExamQuestions(raw, ["short_answer"])[0]?.sourceRefs).toBeUndefined();
  });
});
