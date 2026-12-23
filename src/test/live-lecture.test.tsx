import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveLecture } from "@/components/lexi/lectures";
import { aiErrorMessage } from "@/lib/ai-errors";
import { resetAiPause } from "@/lib/ai-pause";
import { takePendingTranscript } from "@/lib/live-lecture";

type Handler = (payload?: unknown) => void;
class FakeSocket {
  readyState = 0;
  handlers = new Map<string, Handler>();
  on(event: string, handler: Handler) { this.handlers.set(event, handler); }
  connect() { this.readyState = 1; return this; }
  async waitForOpen() { return undefined; }
  close() { this.readyState = 3; }
  sendMedia = vi.fn();
  final(text: string) {
    this.handlers.get("message")?.({ type: "Results", is_final: true, channel: { alternatives: [{ transcript: text }] } });
  }
  drop() { this.readyState = 3; this.handlers.get("close")?.(); }
}
const sockets: FakeSocket[] = [];
const mocks = vi.hoisted(() => ({ token: vi.fn(), analyse: vi.fn() }));

vi.mock("@deepgram/sdk", () => ({
  DeepgramClient: class {
    listen = { v1: { connect: async () => { const socket = new FakeSocket(); sockets.push(socket); return socket; } } };
  },
}));
vi.mock("@/lib/deepgram.functions", () => ({ getDeepgramTemporaryToken: mocks.token }));
vi.mock("@/components/lexi/leave-guard", () => ({ LeaveGuard: () => null, ConfirmDialog: () => null }));
vi.mock("@/components/lexi/shell", () => ({ Shell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/lexi/language-preferences", () => ({
  useLanguagePreference: () => ({ nativeLanguage: "Korean" }),
  NativeLanguageSelect: () => null,
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock("@/lib/gemini.functions", () => ({ analyzeLectureTerms: mocks.analyse, analyzeSelectedAcademicTerm: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/lectures.functions", () => {
  const names = ["saveLecture", "getMyLectures", "getMyCourseStats", "getLectureById", "updateLectureAcademicTerms", "deleteLecture", "updateLectureCourse", "processLecturePresentation", "deleteLecturePresentation", "getMyPresentations", "getPresentationUrl", "uploadPresentation", "deletePresentation"];
  return { getMyCourses: async () => [], ...Object.fromEntries(names.map((name) => [name, vi.fn()])) };
});

class FakeRecorder {
  static isTypeSupported() { return true; }
  state = "inactive";
  onstop: (() => void) | null = null;
  ondataavailable: ((event: { data: { size: number } }) => void) | null = null;
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; this.onstop?.(); }
}

beforeEach(() => {
  resetAiPause();
  sockets.length = 0;
  mocks.analyse.mockReset().mockResolvedValue({ terms: [] });
  mocks.token.mockResolvedValue({ success: true, token: "temporary" });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: vi.fn() }] })) },
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers(); });

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe("Live Lecture pause and resume", () => {
  it("reconnects in the same lecture after the connection closed during a pause, keeping and extending the transcript", async () => {
    render(<LiveLecture />);
    fireEvent.click(screen.getByRole("button", { name: "Start Recording" }));
    await screen.findByRole("button", { name: "Pause" });
    act(() => sockets[0]?.final("Supply and demand set the price."));
    expect(screen.getByText("Supply and demand set the price.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => sockets[0]?.drop()); // Deepgram closes the idle connection

    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await screen.findByRole("button", { name: "Pause" });
    await flush();

    expect(sockets).toHaveLength(2);
    expect(mocks.token).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/no longer active/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() => {
      sockets[1]?.final("Supply and demand set the price."); // repeated after reconnect
      sockets[1]?.final("Equilibrium is where they meet.");
    });
    expect(screen.getByText("Supply and demand set the price. Equilibrium is where they meet.")).toBeInTheDocument();
  });

  it("stays in the same paused lecture with a clear message when reconnecting fails, and Resume can be retried", async () => {
    render(<LiveLecture />);
    fireEvent.click(screen.getByRole("button", { name: "Start Recording" }));
    await screen.findByRole("button", { name: "Pause" });
    act(() => sockets[0]?.final("First part."));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => sockets[0]?.drop());

    mocks.token.mockResolvedValueOnce({ success: false, message: "offline" });
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/transcript is safe/i);
    expect(screen.getByText("First part.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await screen.findByRole("button", { name: "Pause" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("First part.")).toBeInTheDocument();
  });
});


describe("completed recording analysis", () => {
  it("keeps both transcript segments through a temporary limit and drains the final pending segment after Stop", async () => {
    mocks.analyse.mockRejectedValueOnce(new Error(aiErrorMessage("rate_limited", 2000)))
      .mockResolvedValueOnce({ terms: [{ term: "Demand", translation: "수요", definition: "Buying interest", context: "Demand changes prices" }] })
      .mockResolvedValueOnce({ terms: [{ term: "Supply", translation: "공급", definition: "Selling interest", context: "Supply also matters" }] });
    vi.useFakeTimers();
    render(<LiveLecture />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start Recording" })); });
    act(() => sockets[0]?.final("Demand changes prices."));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mocks.analyse).toHaveBeenCalledTimes(1);
    act(() => sockets[0]?.final("Supply also matters."));
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(8000); });
    expect(mocks.analyse).toHaveBeenCalledTimes(3);
    expect(mocks.analyse.mock.calls[0]?.[0]).toMatchObject({ data: { transcript: "Demand changes prices." } });
    expect(mocks.analyse.mock.calls[1]?.[0]).toMatchObject({ data: { transcript: "Demand changes prices." } });
    expect(mocks.analyse.mock.calls[2]?.[0]).toMatchObject({ data: { transcript: "Supply also matters.", existingTerms: ["Demand"] } });
    expect(screen.getByRole("heading", { name: "Demand" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Supply" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Lecture" })).toBeEnabled();
  });
  it("splits a long pending recording without losing text", () => {
    const text = Array.from({ length: 2500 }, () => "Demand shifts").join(" ");
    const chunks: string[] = [];
    let remaining = text;
    while (remaining) {
      const next = takePendingTranscript(remaining);
      expect(next.chunk.length).toBeLessThanOrEqual(10000);
      chunks.push(next.chunk);
      remaining = next.remaining;
    }
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(" ")).toBe(text);
  });
  it("keeps a result that finishes while paused instead of analysing the segment again", async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.analyse.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    vi.useFakeTimers();
    render(<LiveLecture />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start Recording" })); });
    act(() => sockets[0]?.final("Equilibrium is where supply meets demand."));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mocks.analyse).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await act(async () => { finish({ terms: [{ term: "Equilibrium", translation: "균형", definition: "Supply equals demand", example: "Market equilibrium" }] }); });
    expect(screen.getByRole("heading", { name: "Equilibrium" })).toBeInTheDocument();
    expect(screen.getByText(/is where supply meets demand/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(mocks.analyse).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
