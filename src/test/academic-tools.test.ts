import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  confirmAssignmentRequirements, expressionsInText, filterVocabularyItems, groupPresentationsByCourse,
  matchSlidesToTranscript, mergeDictionarySources, normalizeDictionaryTerm, sanitizeConceptMap,
  sourceSignature, splitTranscriptSegments, understandingStatus, type AssignmentResult, type ConceptMap,
} from "@/lib/academic-tools";
import { appendTranscriptSegment, connectionNeedsReconnect } from "@/lib/live-lecture";
import { extractQuestionList, mergeVisualQuestions, normalizeExamQuestions } from "@/lib/exam-questions";

describe("live lecture resume", () => {
  it("a closed or missing connection is reconnected instead of ending the lecture", () => {
    expect(connectionNeedsReconnect(3)).toBe(true);
    expect(connectionNeedsReconnect(undefined)).toBe(true);
    expect(connectionNeedsReconnect(1)).toBe(false);
  });
  it("appends new segments after resuming and keeps the existing transcript", () => {
    expect(appendTranscriptSegment("Supply rises.", "Demand falls.")).toBe("Supply rises. Demand falls.");
  });
  it("does not duplicate a segment repeated after reconnecting", () => {
    expect(appendTranscriptSegment("Supply rises. Demand falls.", "Demand falls.")).toBe("Supply rises. Demand falls.");
    expect(appendTranscriptSegment("the market reaches equilibrium", "reaches equilibrium when prices settle"))
      .toBe("the market reaches equilibrium when prices settle");
  });
});

describe("mock exam question validation", () => {
  const visual = { kind: "bar", title: "Samples", labels: ["A", "B"], values: [12, 30] };
  const choice = { type: "multiple_choice", question: "Which is larger?", options: ["A", "B", "C", "D"], correctAnswer: "B", explanation: "B is 30." };
  it("accepts a bare array or a nested question list", () => {
    expect(extractQuestionList([choice])).toHaveLength(1);
    expect(extractQuestionList({ exam: { questions: [choice] } })).toHaveLength(1);
    expect(extractQuestionList({ text: "sorry" })).toBeNull();
  });
  it("never keeps empty or malformed questions", () => {
    const result = normalizeExamQuestions([
      choice,
      { ...choice, question: "" },
      { ...choice, question: "No explanation?", explanation: "" },
      { ...choice, question: "Answer not an option?", correctAnswer: "Z" },
      { ...choice, question: "Duplicate options?", options: ["A", "A", "C", "D"], correctAnswer: "A" },
      { type: "short_answer", question: "No answer?", options: [], correctAnswer: "", explanation: "x" },
      null,
    ], ["multiple_choice", "short_answer"]);
    expect(result.map((item) => item.question)).toEqual(["Which is larger?"]);
  });
  it("a visual question needs a valid visual; a broken chart drops only that question", () => {
    const result = normalizeExamQuestions([
      { ...choice, visual },
      { ...choice, question: "Broken chart?", visual: { kind: "bar", title: "X", labels: ["A", "B"], values: [1] } },
      { ...choice, question: "No chart?" },
    ], ["multiple_choice"], { requireVisual: true });
    expect(result).toHaveLength(1);
    expect(result[0]?.visual).toMatchObject({ values: [12, 30] });
  });
  it("rebuilds a matching answer key from its pairs", () => {
    const [question] = normalizeExamQuestions([{ type: "matching", question: "Match", options: [], correctAnswer: "wrong", explanation: "x", pairs: [{ left: "a", right: "1" }, { left: "b", right: "2" }] }], ["matching"]);
    expect(JSON.parse(question?.correctAnswer ?? "{}")).toEqual({ a: "1", b: "2" });
    expect(question?.matchingOptions?.sort()).toEqual(["1", "2"]);
  });
  it("adds visual questions without exceeding the requested count", () => {
    const text = normalizeExamQuestions([1, 2, 3, 4, 5].map((n) => ({ ...choice, question: `Q${n}` })), ["multiple_choice"]);
    const visuals = normalizeExamQuestions([{ ...choice, question: "V1", visual }], ["multiple_choice"], { requireVisual: true });
    const merged = mergeVisualQuestions(text, visuals, 5);
    expect(merged).toHaveLength(5);
    expect(merged.filter((item) => item.visual)).toHaveLength(1);
    expect(mergeVisualQuestions(text, [], 5)).toHaveLength(5);
  });
});

describe("vocabulary practice filters", () => {
  const items = [
    { lectureId: "l1", language: "English", term: "elasticity", translation: "탄력성", definition: "d" },
    { lectureId: "l2", language: "English", term: "scarcity", translation: "희소성", definition: "d" },
    { lectureId: "l2", language: "Korean", term: "기회비용", translation: "opportunity cost", definition: "d" },
  ];
  it("shows only the selected lecture and language", () => {
    expect(filterVocabularyItems(items, "l2", "English").map((item) => item.term)).toEqual(["scarcity"]);
    expect(filterVocabularyItems(items, "l2", "Korean").map((item) => item.term)).toEqual(["기회비용"]);
  });
  it("all lectures still respects the chosen language", () => {
    expect(filterVocabularyItems(items, "all", "English")).toHaveLength(2);
    expect(filterVocabularyItems(items, "all", "Korean")).toHaveLength(1);
  });
});

describe("exam presentations grouped by course", () => {
  it("groups by the presentation's course, its lecture's course, or uncategorized", () => {
    const groups = groupPresentationsByCourse(
      [
        { id: "p1", course_id: "c1", lecture_id: null },
        { id: "p2", course_id: null, lecture_id: "l2" },
        { id: "p3", course_id: null, lecture_id: null },
        { id: "p4", course_id: "c1", lecture_id: "l2" },
      ],
      [{ id: "l2", course_id: "c2" }],
    );
    expect(groups.get("c1")?.map((item) => item.id)).toEqual(["p1", "p4"]);
    expect(groups.get("c2")?.map((item) => item.id)).toEqual(["p2"]);
    expect(groups.get("uncategorized")?.map((item) => item.id)).toEqual(["p3"]);
  });
});

describe("personal dictionary duplicates", () => {
  it("treats case and spacing variants as the same term", () => {
    expect(normalizeDictionaryTerm("  Opportunity   Cost ")).toBe(normalizeDictionaryTerm("opportunity cost"));
  });
  it("keeps each lecture once as a source when a term appears in several lectures", () => {
    const source = (lectureId: string) => ({ lectureId, lectureTitle: lectureId, courseId: null, context: "", timestamp: null });
    expect(mergeDictionarySources([source("l1")], [source("l1"), source("l2")]).map((item) => item.lectureId)).toEqual(["l1", "l2"]);
  });
});

describe("understanding gap statuses", () => {
  it("separates strong, developing, weak and untested", () => {
    expect(understandingStatus(10, 8)).toBe("strong");
    expect(understandingStatus(10, 5)).toBe("developing");
    expect(understandingStatus(10, 4)).toBe("weak");
    expect(understandingStatus(0, 0)).toBe("untested");
  });
  it("reuses a cached analysis only while the evidence is unchanged", () => {
    expect(sourceSignature("a:10:8")).toBe(sourceSignature("a:10:8"));
    expect(sourceSignature("a:10:8")).not.toBe(sourceSignature("a:11:8"));
  });
});

describe("concept map sources", () => {
  it("drops concepts and links that do not point at the student's real materials", () => {
    const map: ConceptMap = {
      title: "Economics",
      concepts: [
        { id: "a", name: "Scarcity", definition: "d", explanation: "e", topic: "Basics", sources: [{ kind: "lecture", id: "real", title: "L1" }, { kind: "lecture", id: "fake", title: "?" }] },
        { id: "b", name: "Invented", definition: "d", explanation: "e", topic: "Basics", sources: [{ kind: "lecture", id: "fake", title: "?" }] },
      ],
      relationships: [{ from: "a", to: "b", label: "causes" }],
    };
    const clean = sanitizeConceptMap(map, new Set(["real"]));
    expect(clean.concepts.map((concept) => concept.id)).toEqual(["a"]);
    expect(clean.concepts[0]?.sources.map((source) => source.id)).toEqual(["real"]);
    expect(clean.relationships).toEqual([]);
  });
});

describe("assignment decoder requirements", () => {
  it("confirms only requirements quoted from the supplied instructions", () => {
    const decoded: AssignmentResult = {
      title: "Essay", simpleSummary: "s", tasks: ["Write an essay"], workPlan: ["Plan"], deadlines: [], wordLimits: [], submissionFormats: [],
      terminology: [], confirmedRequirements: [], unclearInstructions: [],
      requirements: [
        { requirement: "1500 words", evidence: "Maximum 1500 words" },
        { requirement: "APA style", evidence: "Use APA 7th edition" },
      ],
    };
    const checked = confirmAssignmentRequirements(decoded, "Write a critical essay.  maximum 1500 words. Submit as PDF.");
    expect(checked.requirements.map((item) => item.requirement)).toEqual(["1500 words"]);
    expect(checked.unclearInstructions[0]).toContain("APA style");
  });
});

describe("professor's language decoder", () => {
  it("keeps only expressions that occur in the lecture text", () => {
    const text = "So, by and large, demand is elastic here.";
    expect(expressionsInText([{ phrase: "By and large" }, { phrase: "at the end of the day" }], text)).toEqual([{ phrase: "By and large" }]);
  });
});

describe("lecture recovery and slide connection", () => {
  const transcript = "Today we discuss photosynthesis in plant chloroplasts and how light energy becomes glucose. Next week there is a quiz, so please bring a pencil and arrive early. Finally we cover mitochondria, cellular respiration and the production of ATP molecules.";
  it("splits a saved transcript into selectable passages with estimated times", () => {
    const segments = splitTranscriptSegments("A. ".repeat(400), 600);
    expect(segments.length).toBeGreaterThan(1);
    expect(segments[0]?.timestamp).toBe(0);
    expect(segments.at(-1)?.timestamp ?? 0).toBeGreaterThan(0);
    expect(segments.every((segment) => segment.timestampApproximate)).toBe(true);
  });
  it("links a slide to the transcript passage about the same content", () => {
    const [slide] = matchSlidesToTranscript("Slide 1\nPhotosynthesis: chloroplasts convert light energy into glucose", transcript, 300);
    expect(slide?.transcriptPassage).toContain("photosynthesis");
    expect(slide?.confidence).not.toBe("low");
  });
  it("marks an unrelated slide as uncertain instead of claiming a match", () => {
    const [slide] = matchSlidesToTranscript("Slide 1\nMedieval feudal taxation ledgers", transcript, 300);
    expect(slide?.confidence).toBe("low");
  });
});

describe("data ownership of the new study tools", () => {
  const source = readFileSync("src/lib/academic.functions.ts", "utf8");
  it("every new server function requires a signed-in student", () => {
    const functions = source.match(/createServerFn\(/g)?.length ?? 0;
    expect(functions).toBeGreaterThan(8);
    expect(source.match(/\.middleware\(\[\.\.\.auth\]\)/g)?.length).toBe(functions);
  });
  it("every table read or write is scoped to the signed-in student", () => {
    const chains = source.split(/\.from\("/).slice(1).map((part) => part.split(";")[0] ?? "");
    for (const chain of chains) {
      expect(/user_id|\.eq\("id", context\.userId\)|\.eq\("id", userId\)/.test(chain), chain.slice(0, 80)).toBe(true);
    }
  });
});
