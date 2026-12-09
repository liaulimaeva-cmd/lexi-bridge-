import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "@/components/lexi/dashboard";
import { ErrorState } from "@/components/lexi/states";
import { aiFailureMessage } from "@/lib/ai-errors";
import { buildOverview } from "@/lib/overview";

const mocks = vi.hoisted(() => ({ overview: vi.fn() }));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-student", () => ({ useProfile: () => ({ profile: { full_name: "Mina Park" }, user: null, isLoading: false }) }));
vi.mock("@/lib/overview.functions", () => ({ getOverview: mocks.overview }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);
const none = { courses: [], lectures: [], presentations: [], progress: [], practiceSessions: [], examSessions: [], assignments: [], dictionaryCount: 0 };

describe("Overview screen", () => {
  it("shows the student's real courses, insights and activity", async () => {
    mocks.overview.mockResolvedValue(buildOverview({
      ...none,
      courses: [{ id: "c1", name: "Economics", created_at: "2026-01-01T00:00:00Z" }],
      lectures: [{ id: "l1", title: "Elasticity", course_id: "c1", created_at: "2026-02-01T00:00:00Z", duration: 3600, termCount: 5 }],
      progress: [{ lecture_id: "l1", attempts: 10, correct_answers: 4, needs_review: true, updated_at: "2026-02-02T00:00:00Z" }],
      examSessions: [{ id: "e1", course_id: "c1", topic: "Midterm", lecture_ids: ["l1"], total_questions: 10, correct_answers: 4, created_at: "2026-02-03T00:00:00Z" }],
    }));
    wrap(<Dashboard />);
    expect(await screen.findByText("Review 1 term you missed")).toBeInTheDocument();
    expect(screen.getByText("Economics")).toBeInTheDocument();
    expect(screen.getByText("40% correct in practice", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Mock exam: 4/10 correct")).toBeInTheDocument();
    expect(screen.getByText("1 taken · average 40% · latest 40%")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Decode Assignment/ })).toHaveAttribute("href", "/assignments");
  });

  it("shows honest empty states for a new student instead of sample numbers", async () => {
    mocks.overview.mockResolvedValue(buildOverview(none));
    wrap(<Dashboard />);
    expect(await screen.findByText("Record your first lecture")).toBeInTheDocument();
    expect(screen.getByText("No courses yet")).toBeInTheDocument();
    expect(screen.getByText("No insights yet")).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });

  it("explains a loading failure and lets the student retry", async () => {
    mocks.overview.mockRejectedValueOnce(new Error("Could not load your overview. Please try again."));
    mocks.overview.mockResolvedValue(buildOverview(none));
    wrap(<Dashboard />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your overview");
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("Record your first lecture")).toBeInTheDocument();
  });
});

describe("AI error message", () => {
  it("points to Settings for a rejected key and offers retry only when given", () => {
    render(<ErrorState message={aiFailureMessage("invalid_key")} />);
    expect(screen.getByRole("link", { name: /Open Settings/ })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });
});
