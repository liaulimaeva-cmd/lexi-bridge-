import { describe, expect, it } from "vitest";
import { customLearningSchema, examDeadline, examExpired, remainingExamSeconds, presentationError, isDuplicatePresentation, validatedVisual, lectureNotesSchema } from "@/lib/learning-tools";

describe("optional exam timing", () => {
  it("untimed exams have no countdown or time-based submission", () => {
    const deadline = examDeadline(false, 60, 1000);
    expect(deadline).toBeNull();
    expect(remainingExamSeconds(deadline, 999999999)).toBeNull();
    expect(examExpired(deadline, 999999999)).toBe(false);
  });
  it("a student-selected 30-minute exam expires exactly 30 minutes after starting", () => {
    const deadline = examDeadline(true, 30, 1000);
    expect(deadline).toBe(1801000);
    expect(examExpired(deadline, 1800999)).toBe(false);
    expect(examExpired(deadline, 1801000)).toBe(true);
  });
  it("the same deadline keeps counting down across question changes and background-tab delays", () => {
    const deadline = examDeadline(true, 30, 1000);
    expect(remainingExamSeconds(deadline, 61000)).toBe(1740);
    expect(remainingExamSeconds(deadline, 301000)).toBe(1500);
    expect(remainingExamSeconds(deadline, 1802000)).toBe(0);
  });
});

describe("batch presentation rules", () => {
  it("accepts PDF, PPT and PPTX", () => {
    for (const name of ["lecture.pdf", "lecture.ppt", "lecture.PPTX"]) expect(presentationError({ name, size: 1000 })).toBeNull();
    expect(presentationError({ name: "lecture.exe", size: 1000 })).not.toBeNull();
  });
  it("rejects empty and oversized files without rejecting exactly 20 MB", () => {
    expect(presentationError({ name: "lecture.pdf", size: 0 })).not.toBeNull();
    expect(presentationError({ name: "lecture.pdf", size: 20 * 1024 * 1024 })).toBeNull();
    expect(presentationError({ name: "lecture.pdf", size: 20 * 1024 * 1024 + 1 })).not.toBeNull();
  });
  it("skips repeated name-and-size uploads but allows a changed file", () => {
    const existing = [{ file_name: "Lecture.pdf", file_size: 1000 }];
    expect(isDuplicatePresentation({ name: "lecture.pdf", size: 1000 }, existing)).toBe(true);
    expect(isDuplicatePresentation({ name: "lecture.pdf", size: 1001 }, existing)).toBe(false);
  });
});

describe("custom practice and educational visuals", () => {
  it("accepts combined written instructions and image examples", () => {
    const parsed = customLearningSchema.parse({ additionalInstructions: "Create original university biology questions.", exampleImages: [{ name: "example.png", mimeType: "image/png", data: "aGVsbG8=" }], includeVisuals: true });
    expect(parsed.additionalInstructions).toContain("biology");
    expect(parsed.exampleImages).toHaveLength(1);
    expect(parsed.includeVisuals).toBe(true);
  });
  it("rejects unsupported images before inference", () => {
    expect(customLearningSchema.safeParse({ exampleImages: [{ name: "bad.svg", mimeType: "image/svg+xml", data: "aGVsbG8=" }] }).success).toBe(false);
  });
  it("preserves a question's chart data through saved JSON", () => {
    const question = { question: "Which sample has the largest value?", visual: { kind: "bar", title: "Samples", labels: ["A", "B"], values: [12, 30], xLabel: "Sample", yLabel: "Count", caption: "Hypothetical exercise data" } };
    const restored = JSON.parse(JSON.stringify(question)) as { visual: unknown };
    expect(validatedVisual(restored.visual)).toMatchObject({ values: [12, 30] });
  });
  it("rejects charts whose labels do not match values", () => {
    expect(validatedVisual({ kind: "line", title: "Trend", labels: ["A", "B"], values: [12] })).toBeUndefined();
  });
  it("accepts a process diagram with a blank step for identification", () => {
    expect(validatedVisual({ kind: "process", title: "Process", labels: ["Input", "?", "Output"], values: [] })).toMatchObject({ labels: ["Input", "?", "Output"] });
  });
});

describe("paired academic notes", () => {
  const note = { title: "Lecture", introduction: "Context", sections: [{ heading: "Definition", content: "A supported explanation." }], keyTakeaways: ["A supported takeaway."] };
  it("requires both Standard and Simple notes", () => {
    expect(lectureNotesSchema.safeParse({ standard: note }).success).toBe(false);
    expect(lectureNotesSchema.safeParse({ standard: note, simple: note }).success).toBe(true);
  });
  it("rejects empty sections instead of saving incomplete notes", () => {
    expect(lectureNotesSchema.safeParse({ standard: { ...note, sections: [{ heading: "", content: "" }] }, simple: note }).success).toBe(false);
  });
});