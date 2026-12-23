import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamPreparation } from "@/components/lexi/exam-preparation";

const mocks = vi.hoisted(() => ({ generate: vi.fn(), save: vi.fn(), regenerate: vi.fn() }));
vi.mock("@/lib/academic.functions", () => ({ regenerateQuestionVisual: mocks.regenerate }));
vi.mock("@/components/lexi/leave-guard", () => ({ LeaveGuard: () => null, ConfirmDialog: () => null }));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/lib/lectures.functions", () => ({ getMyCourses: async () => [], getMyLectures: async () => [], getMyPresentations: async () => [], uploadPresentation: vi.fn() }));
vi.mock("@/lib/gemini.functions", () => ({ generateMockExam: mocks.generate }));
vi.mock("@/lib/practice.functions", () => ({ getExamSessions: async () => [], saveExamSession: mocks.save, updateExamSessionReview: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

async function startExam(timed: boolean) {
  mocks.generate.mockResolvedValue({ questions: [{ type: "multiple_choice", question: "Which sample is larger?", options: ["A", "B", "C", "D"], correctAnswer: "B", explanation: "B has the largest count.", visual: { kind: "bar", title: "Sample counts", labels: ["A", "B"], values: [12,30] } }], lectureIds: [], courseId: null, examLanguage: "English" });
  mocks.save.mockResolvedValue({ session: { id: "saved-exam" } });
  render(<ExamPreparation />);
  await screen.findByLabelText("3. Based on Topic");
  fireEvent.change(screen.getByLabelText("3. Based on Topic"), { target: { value: "Comparing samples" } });
  if (timed) {
    fireEvent.click(screen.getByRole("button", { name: /^Timed$/ }));
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), { target: { value: "1" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Generate Mock Exam" }));
  await screen.findByText("Which sample is larger?");
}

describe("exam submission flow", () => {
  it("continues missing visuals later without rewriting answered questions or restarting the deadline", async () => {
    const original = { type: "multiple_choice", question: "Which sample is larger?", options: ["A", "B", "C", "D"], correctAnswer: "B", explanation: "B is larger.", visual: { kind: "bar", title: "Sample counts", labels: ["A", "B"], values: [12, 30] } };
    const pending = { blueprint: { vocabulary: [], grammar: [], learningPriorities: [] }, lectureLanguage: "English", count: 1, waitMs: 180000 };
    mocks.generate.mockResolvedValueOnce({ questions: [original], visualRetry: pending, lectureIds: [], courseId: null, examLanguage: "English" });
    mocks.generate.mockResolvedValueOnce({ questions: [{ ...original, question: "Which share is smaller?", visual: { kind: "pie", title: "New shares", labels: ["A", "B"], values: [12, 30] } }], visualRetry: null });
    mocks.save.mockResolvedValue({ session: { id: "saved-exam" } });
    render(<ExamPreparation />);
    await screen.findByLabelText("3. Based on Topic");
    fireEvent.change(screen.getByLabelText("3. Based on Topic"), { target: { value: "Comparing samples" } });
    fireEvent.click(screen.getByRole("button", { name: /^Timed$/ }));
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate Mock Exam" }));
    await screen.findByText("Which sample is larger?");
    fireEvent.click(screen.getByRole("button", { name: "○ B" }));
    const before = screen.getByRole("timer").textContent;
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Continue missing visuals (1)" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText("Which share is smaller?")).toBeInTheDocument();
    expect(screen.getByText("Which sample is larger?")).toBeInTheDocument();
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.generate.mock.calls[1]?.[0]).toMatchObject({ data: { visualsOnly: { count: 1, avoid: [original.question] } } });
    expect(before).toBe("Time remaining1:00");
    expect(screen.getByRole("timer").textContent).toBe("Time remaining0:57");
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "○ B" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit Exam" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const saved = mocks.save.mock.calls[0]?.[0] as { data: { questions: unknown[]; answers: { answer: string }[] } };
    expect(saved.data.questions[0]).toMatchObject(original);
    expect(saved.data.answers[0]?.answer).toBe("B");
    expect(saved.data.questions).toHaveLength(2);
  });
  it("automatically finishes a timed exam, including unanswered questions, and saves the result", async () => {
    await startExam(true);
    expect(screen.getByRole("timer")).toHaveTextContent("1:00");
    vi.useFakeTimers();
    await act(async () => {
      vi.advanceTimersByTime(60000);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByText("Time is up — exam completed!")).toBeInTheDocument();
    expect(mocks.save).toHaveBeenCalledTimes(1);
    const call = mocks.save.mock.calls[0]?.[0] as { data: { answers: { answer: string }[]; correctAnswers: number; questions: { visual: unknown }[] } };
    expect(call.data.answers).toHaveLength(1);
    expect(call.data.answers[0]?.answer).toBe("");
    expect(call.data.correctAnswers).toBe(0);
    expect(call.data.questions[0]?.visual).toBeDefined();
  });
  it("untimed exams do not auto-submit and save only after a student completes them", async () => {
    await startExam(false);
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    vi.useFakeTimers();
    await act(async () => { vi.advanceTimersByTime(7200000); });
    expect(mocks.save).not.toHaveBeenCalled();
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "○ B" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit Exam" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Exam completed!")).toBeInTheDocument();
  });
  it("regenerating one visual keeps the question, the chosen answer, the timer and the other questions", async () => {
    await startExam(true);
    fireEvent.click(screen.getByRole("button", { name: "○ B" }));
    const timerBefore = screen.getByRole("timer").textContent;
    mocks.regenerate.mockResolvedValue({ visual: { kind: "pie", title: "Sample shares", labels: ["A", "B"], values: [12, 30], xLabel: "", yLabel: "", caption: "" }, message: "" });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate visual" }));
    await screen.findByText("Sample shares");
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    const sent = mocks.regenerate.mock.calls[0]?.[0] as { data: { question: string; correctAnswer: string } };
    expect(sent.data).toMatchObject({ question: "Which sample is larger?", correctAnswer: "B" });
    expect(screen.getByText("Which sample is larger?")).toBeInTheDocument();
    expect(screen.getByRole("timer").textContent).toBe(timerBefore);
    fireEvent.click(screen.getByRole("button", { name: "Submit Exam" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const call = mocks.save.mock.calls[0]?.[0] as { data: { answers: { answer: string }[]; correctAnswers: number; questions: { question: string; correctAnswer: string; options: string[]; explanation: string; visual: { kind: string } }[] } };
    expect(call.data.answers[0]?.answer).toBe("B");
    expect(call.data.correctAnswers).toBe(1);
    expect(call.data.questions[0]).toMatchObject({ question: "Which sample is larger?", correctAnswer: "B", options: ["A", "B", "C", "D"], explanation: "B has the largest count.", visual: { kind: "pie" } });
  });
  it("a failed regeneration leaves the question and its visual as they were", async () => {
    await startExam(false);
    mocks.regenerate.mockRejectedValue(new Error("Gemini is busy."));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate visual" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("left exactly as it was");
    expect(screen.getByText("Sample counts")).toBeInTheDocument();
    expect(screen.getByText("Which sample is larger?")).toBeInTheDocument();
  });
});