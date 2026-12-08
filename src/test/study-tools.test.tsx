import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LectureRecovery } from "@/components/lexi/academic/recovery";
import { UnderstandingTopicCard } from "@/components/lexi/academic/understanding";
import { ConceptMapView } from "@/components/lexi/academic/concept-map";
import { SlideDetail } from "@/components/lexi/academic/slide-connections";

const mocks = vi.hoisted(() => ({ recover: vi.fn(), decode: vi.fn(), save: vi.fn() }));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, search }: { children: React.ReactNode; to: string; search?: Record<string, unknown> }) => <a href={to} data-search={JSON.stringify(search ?? {})}>{children}</a>,
  useNavigate: () => vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/academic.functions", () => ({
  getStudyLibrary: async () => ({ nativeLanguage: "Korean", courses: [], presentations: [], lectures: [{ id: "lec-1", title: "Microeconomics", courseId: null, language: "English", duration: 600, hasTranscript: true }] }),
  getLectureSegments: async () => ({ id: "lec-1", title: "Microeconomics", language: "English", duration: 600, segments: [
    { index: 0, text: "Welcome back everyone.", timestamp: 0, timestampApproximate: true },
    { index: 1, text: "Elasticity measures responsiveness.", timestamp: 240, timestampApproximate: true },
  ] }),
  recoverLecturePassage: mocks.recover,
  decodeProfessorLanguage: mocks.decode,
  saveDictionaryEntry: mocks.save,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const wrap = (node: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>);

describe("Lecture Recovery", () => {
  it("explains exactly the transcript passage the student selected and links back to its lecture time", async () => {
    mocks.recover.mockResolvedValue({
      passage: "Elasticity measures responsiveness.", lectureId: "lec-1", lectureTitle: "Microeconomics", lectureLanguage: "English", timestamp: 240,
      result: { simplerExplanation: "It shows how much buyers react.", translation: "탄력성은 반응 정도를 측정합니다.", summary: "요약", example: "", difficultTerms: [{ term: "Elasticity", explanation: "반응 정도" }] },
    });
    mocks.save.mockResolvedValue({ merged: false, entry: { term: "Elasticity" } });
    wrap(<LectureRecovery lectureId="lec-1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Elasticity measures responsiveness/ }));
    fireEvent.click(screen.getByRole("button", { name: "Explain this passage" }));
    expect(await screen.findByText("It shows how much buyers react.")).toBeInTheDocument();
    expect(mocks.recover).toHaveBeenCalledWith({ data: { lectureId: "lec-1", passage: "Elasticity measures responsiveness." } });
    expect(screen.getByText(/Microeconomics · ≈ 4:00/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save to dictionary" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(mocks.save.mock.calls[0]?.[0]).toMatchObject({ data: { term: "Elasticity", lectureId: "lec-1", context: "Elasticity measures responsiveness.", timestamp: 240 } });
  });

  it("shows the professor's phrase with its lecture context and saves it to the dictionary", async () => {
    mocks.decode.mockResolvedValue({ lectureId: "lec-1", lectureTitle: "Microeconomics", lectureLanguage: "English", expressions: [
      { phrase: "by and large", meaning: "mostly", translation: "대체로", example: "By and large, prices rose.", context: "By and large, demand is elastic." },
    ] });
    mocks.save.mockResolvedValue({ merged: true, entry: { term: "by and large" } });
    wrap(<LectureRecovery lectureId="lec-1" segment={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Decode professor's language" }));
    expect(await screen.findByText("“by and large”")).toBeInTheDocument();
    expect(screen.getByText("In the lecture: By and large, demand is elastic.")).toBeInTheDocument();
    expect(mocks.decode).toHaveBeenCalledWith({ data: { lectureId: "lec-1", passage: "Elasticity measures responsiveness." } });
    fireEvent.click(screen.getByRole("button", { name: "Save to dictionary" }));
    expect(await screen.findByText(/Already in your dictionary/)).toBeInTheDocument();
  });
});

describe("Understanding Gap Detector", () => {
  it("shows an untested topic as not tested rather than weak", () => {
    render(<UnderstandingTopicCard topic={{ name: "Game theory", status: "untested", score: null, attempts: 0, correct: 0, explanation: "No answers yet.", recommendation: "Try practice.", lectureIds: [], relatedTerms: [] }} />);
    expect(screen.getByText("Not tested yet")).toBeInTheDocument();
    expect(screen.getByText("No answers recorded yet")).toBeInTheDocument();
    expect(screen.queryByText("Needs study")).not.toBeInTheDocument();
  });
});

describe("Academic Concept Map", () => {
  it("opens a concept with its definition and links to the real source lecture", () => {
    const map = { title: "Economics", relationships: [], concepts: [{ id: "a", name: "Scarcity", definition: "Limited resources.", explanation: "Wants exceed resources.", topic: "Basics", sources: [{ kind: "lecture" as const, id: "lec-1", title: "Microeconomics" }] }] };
    const { rerender } = render(<ConceptMapView map={map} courseId="c1" selectedId={null} onSelect={() => undefined} />);
    expect(screen.getByRole("button", { name: "Scarcity" })).toBeInTheDocument();
    rerender(<ConceptMapView map={map} courseId="c1" selectedId="a" onSelect={() => undefined} />);
    expect(screen.getByText("Limited resources.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Microeconomics" })).toHaveAttribute("href", "/lectures/$lectureId");
  });
});

describe("Slide-to-Lecture Connection", () => {
  const slide = { slideNumber: 2, title: "Elasticity", text: "Elasticity of demand", topics: ["elasticity"], segmentIndex: 1, transcriptPassage: "Elasticity measures responsiveness.", timestamp: 240, timestampApproximate: true, score: 0.1 };
  it("shows the transcript passage, its time and a jump link to that lecture section", () => {
    render(<SlideDetail slide={{ ...slide, confidence: "high" }} lectureId="lec-1" />);
    expect(screen.getByText("Elasticity measures responsiveness.")).toBeInTheDocument();
    expect(screen.getByText(/≈ 4:00/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jump to this part of the lecture" })).toHaveAttribute("data-search", JSON.stringify({ lecture: "lec-1", segment: 1 }));
    expect(screen.queryByText(/only the closest passage/)).not.toBeInTheDocument();
  });
  it("flags an uncertain match", () => {
    render(<SlideDetail slide={{ ...slide, confidence: "low" }} lectureId="lec-1" />);
    expect(screen.getByText("Uncertain match")).toBeInTheDocument();
    expect(screen.getByText(/only the closest passage/)).toBeInTheDocument();
  });
});
