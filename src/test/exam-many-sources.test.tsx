import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamPreparation } from "@/components/lexi/exam-preparation";

const presentations = Array.from({ length: 20 }, (_, index) => ({
  id: `00000000-0000-4000-8000-0000000000${String(index + 10)}`,
  lecture_id: null,
  course_id: "course-1",
  file_name: `Week ${index + 1}.pptx`,
}));
const mocks = vi.hoisted(() => ({ generate: vi.fn(), prepare: vi.fn(), analyse: vi.fn() }));
vi.mock("@/lib/academic.functions", () => ({ regenerateQuestionVisual: vi.fn() }));
vi.mock("@/components/lexi/leave-guard", () => ({ LeaveGuard: () => null, ConfirmDialog: () => null }));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/lib/lectures.functions", () => ({
  getMyCourses: async () => [{ id: "course-1", name: "Microeconomics" }],
  getMyLectures: async () => [],
  getMyPresentations: async () => presentations,
  uploadPresentation: vi.fn(),
}));
vi.mock("@/lib/gemini.functions", () => ({ generateMockExam: mocks.generate }));
vi.mock("@/lib/exam-materials.functions", () => ({ prepareExamMaterials: mocks.prepare, analyzeExamMaterialBatch: mocks.analyse }));
vi.mock("@/lib/practice.functions", () => ({ getExamSessions: async () => [], saveExamSession: vi.fn(), updateExamSessionReview: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("mock exam from a whole course", () => {
  it("accepts twenty presentations, analyses them part by part, names a failed file and still creates the exam", async () => {
    mocks.prepare.mockResolvedValue({
      mode: "staged",
      totalTokens: 180000,
      sources: presentations.map((item, index) => ({
        key: `presentation:${item.id}`,
        kind: "presentation",
        id: item.id,
        title: item.file_name,
        tokens: 9000,
        batchCount: 2,
        // The first five were analysed for an earlier exam and are reused.
        pendingBatches: index < 5 ? [] : [0, 1],
        problem: index === 19 ? "No text could be read from this file." : null,
      })),
    });
    mocks.analyse.mockResolvedValue({ status: "analysed" });
    mocks.generate.mockResolvedValue({
      questions: [{ type: "short_answer", question: "What links elasticity and revenue?", options: [], correctAnswer: "Elastic demand lowers revenue when price rises", explanation: "Weeks 3 and 12 connect them.", sourceRefs: ["Week 3.pptx — slide 4", "Week 12.pptx — slide 2"] }],
      visualNotice: null,
      sourceNotices: ['"Week 20.pptx" was left out. No text could be read from this file.'],
      processing: { mode: "staged", sourceCount: 19, coveredSources: 2, omittedConcepts: 0, estimatedTokens: 180000 },
      lectureIds: [],
      courseId: null,
      examLanguage: "English",
    });

    render(<ExamPreparation />);
    fireEvent.click(await screen.findByRole("button", { name: /Microeconomics/ }));
    fireEvent.click(screen.getByRole("button", { name: "Select whole course" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate Mock Exam" }));

    await screen.findByText("What links elasticity and revenue?");
    expect(screen.queryByText(/up to 10/)).not.toBeInTheDocument();
    const prepared = mocks.prepare.mock.calls[0]?.[0] as { data: { presentationIds: string[] } };
    expect(prepared.data.presentationIds).toHaveLength(20);
    // 14 readable, not yet analysed presentations × 2 parts; the unreadable file is never sent.
    expect(mocks.analyse).toHaveBeenCalledTimes(28);
    const generated = mocks.generate.mock.calls[0]?.[0] as { data: { presentationIds: string[] } };
    expect(generated.data.presentationIds).toHaveLength(20);
    expect(screen.getByText(/Built from 19 sources/)).toBeInTheDocument();
    expect(screen.getByText(/"Week 20.pptx" was left out\. No text could be read from this file\./)).toBeInTheDocument();
  });

  it("shows which step is running and how many sources are being processed", async () => {
    mocks.prepare.mockResolvedValue({
      mode: "staged",
      totalTokens: 40000,
      sources: presentations.slice(0, 3).map((item) => ({ key: `presentation:${item.id}`, kind: "presentation", id: item.id, title: item.file_name, tokens: 9000, batchCount: 1, pendingBatches: [0], problem: null })),
    });
    let release: () => void = () => undefined;
    mocks.analyse.mockImplementation(() => new Promise<void>((resolve) => { release = resolve; }));
    mocks.generate.mockResolvedValue({ questions: [], lectureIds: [], courseId: null, examLanguage: "English" });

    render(<ExamPreparation />);
    fireEvent.click(await screen.findByRole("button", { name: /Microeconomics/ }));
    fireEvent.click(screen.getByRole("button", { name: "Select whole course" }));
    fireEvent.click(screen.getByRole("button", { name: "Generate Mock Exam" }));

    await waitFor(() => expect(screen.getByText(/0 of 3 sources analysed/)).toBeInTheDocument());
    expect(screen.getByText("Analysing topics and concepts")).toBeInTheDocument();
    expect(screen.getByText("Reading selected materials")).toBeInTheDocument();
    release();
  });
});
