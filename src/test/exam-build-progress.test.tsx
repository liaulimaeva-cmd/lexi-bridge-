import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExamBuildProgress } from "@/components/lexi/exam-build-progress";
import type { PipelineProgress } from "@/lib/exam-pipeline";

const base: PipelineProgress = {
  stage: "analysing",
  sourceCount: 4,
  reusedSources: 1,
  sourcesDone: 1,
  sourcesToAnalyse: 3,
  partsDone: 2,
  partsTotal: 6,
  currentTitle: "Week 3.pptx",
  problems: [],
};

describe("exam progress while Gemini limits requests", () => {
  it("shows no pause notice during a normal run", () => {
    render(<ExamBuildProgress progress={base} />);
    expect(screen.queryByTestId("exam-wait")).toBeNull();
    expect(screen.getByText(/retries automatically/)).toBeInTheDocument();
  });

  it("says the run is paused, counts down, and explains the slower pace", () => {
    render(<ExamBuildProgress progress={{ ...base, waitingUntil: Date.now() + 30_000, paced: true }} />);
    expect(screen.getByTestId("exam-wait")).toHaveTextContent(/Continuing automatically in (29|30)s/);
    expect(screen.getByText(/one at a time/)).toBeInTheDocument();
  });
});
