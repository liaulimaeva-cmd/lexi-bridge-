import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamPreparation } from "@/components/lexi/exam-preparation";

const mocks = vi.hoisted(() => ({ generate: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/academic.functions", () => ({ regenerateQuestionVisual: vi.fn() }));
vi.mock("@/components/lexi/leave-guard", () => ({
  LeaveGuard: () => null,
  ConfirmDialog: ({ open, confirmLabel, onConfirm }: { open: boolean; confirmLabel: string; onConfirm: () => void }) => (open ? <button onClick={onConfirm}>{`Confirm: ${confirmLabel}`}</button> : null),
}));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/lib/lectures.functions", () => ({ getMyCourses: async () => [], getMyLectures: async () => [], getMyPresentations: async () => [], uploadPresentation: vi.fn() }));
vi.mock("@/lib/gemini.functions", () => ({ generateMockExam: mocks.generate }));
vi.mock("@/lib/practice.functions", () => ({ getExamSessions: async () => [], saveExamSession: mocks.save, updateExamSessionReview: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { user: { id: "student-1" } } } }) } } }));

afterEach(() => { cleanup(); vi.clearAllMocks(); window.localStorage.clear(); });

const question = (text: string) => ({ type: "multiple_choice", question: text, options: ["A", "B", "C", "D"], correctAnswer: "B", explanation: "Because." });

describe("unfinished mock exam", () => {
  it("comes back after the page is closed with its answers, is not submitted, and can be abandoned", async () => {
    mocks.generate.mockResolvedValue({ questions: [question("First question?"), question("Second question?")], lectureIds: [], courseId: null, examLanguage: "English" });
    const first = render(<ExamPreparation />);
    await screen.findByLabelText("3. Based on Topic");
    fireEvent.change(screen.getByLabelText("3. Based on Topic"), { target: { value: "Samples" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate Mock Exam" }));
    await screen.findByText("First question?");
    fireEvent.click(screen.getAllByRole("button", { name: "○ B" })[0]!);
    first.unmount();

    render(<ExamPreparation />);
    await screen.findByText("Your unfinished exam was restored.", { exact: false });
    expect(screen.getByText("1/2 answered")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit Exam" })).toBeDisabled();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.generate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Abandon Exam" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm: Abandon Exam" }));
    await screen.findByRole("button", { name: "Generate Mock Exam" });
    await waitFor(() => expect(window.localStorage.getItem("lexi:exam-draft:student-1")).toBeNull());
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
