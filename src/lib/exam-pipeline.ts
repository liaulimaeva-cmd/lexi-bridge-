// Browser-safe runner for preparing exam materials: reads the selection, analyses only the
// parts that are not already saved, a few at a time, and reports progress. A file that
// cannot be processed is named and skipped; a short Gemini limit pauses the run and then
// continues with the same part at a slower pace; only a key or used-up quota stops it.
import { aiFailureKindFromMessage, aiFailureMessage, aiRetryAfterMs } from "@/lib/ai-errors";
import type { MaterialKind } from "@/lib/exam-materials";

export type PreparedSource = {
  key: string;
  kind: MaterialKind;
  id: string;
  title: string;
  tokens: number;
  batchCount: number;
  pendingBatches: number[];
  problem: string | null;
};
export type PreparedMaterials = { mode: "direct" | "staged"; totalTokens: number; sources: PreparedSource[] };
export type SourceProblem = { title: string; reason: string };
export type PipelineStage = "reading" | "extracting" | "analysing" | "writing" | "finishing";
export type PipelineProgress = {
  stage: PipelineStage;
  sourceCount: number;
  /** Sources whose saved analysis is reused in full. */
  reusedSources: number;
  sourcesDone: number;
  sourcesToAnalyse: number;
  partsDone: number;
  partsTotal: number;
  currentTitle: string;
  problems: SourceProblem[];
  /** Set while the run is paused for a Gemini limit: the time (ms since epoch) it continues by itself. */
  waitingUntil?: number | null;
  /** True once a limit was met: parts are then sent one at a time with a gap between them. */
  paced?: boolean;
};

export const pipelineSteps: { stage: PipelineStage; label: string }[] = [
  { stage: "reading", label: "Reading selected materials" },
  { stage: "extracting", label: "Extracting lecture content" },
  { stage: "analysing", label: "Analysing topics and concepts" },
  { stage: "writing", label: "Combining course materials and creating exam questions" },
  { stage: "finishing", label: "Preparing the final exam" },
];

/** A wrong key or exhausted quota on every connected key fails every remaining request, so the run stops at once. */
export function stopsWholeRun(message: string): boolean {
  const kind = aiFailureKindFromMessage(message);
  return kind === "invalid_key" || kind === "quota" || kind === "permission" || kind === "keys_exhausted" || kind === "still_limited";
}

/** A per-minute limit or a busy service passes by itself: the part is asked for again after a pause. */
export function isShortLimit(message: string): boolean {
  const kind = aiFailureKindFromMessage(message);
  return kind === "rate_limited" || kind === "overloaded";
}

/** Gap between requests once Gemini has asked us to slow down. */
export const PACED_GAP_MS = 4_000;
/** Pause used when Gemini does not say how long to wait; it grows while the limit keeps returning. */
export const DEFAULT_PAUSE_MS = 20_000;
/** A longer wait than this is not a short limit: the run stops with a clear message and keeps what is saved. */
export const MAX_PAUSE_MS = 90_000;
export const MAX_PAUSES_PER_PART = 4;
export const MAX_TOTAL_PAUSE_MS = 8 * 60_000;

type Timing = { sleep?: (ms: number) => Promise<void>; now?: () => number; random?: () => number };
const realSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** How long to pause: Google's own figure when it gave one, otherwise a growing default; a little jitter either way. Null means "too long to wait". */
export function pauseLength(askedMs: number | null, streak: number, random: () => number = Math.random): number | null {
  if (askedMs !== null && askedMs > MAX_PAUSE_MS) return null;
  const base = askedMs ?? Math.min(60_000, Math.round(DEFAULT_PAUSE_MS * 1.5 ** streak));
  return Math.round(base + 1000 + random() * 1500);
}

function limitedAnswer(value: unknown): { waitMs: number | null; busy: boolean } | null {
  if (typeof value !== "object" || value === null || !("status" in value) || value.status !== "limited") return null;
  const waitMs = "waitMs" in value && typeof value.waitMs === "number" && Number.isFinite(value.waitMs) ? value.waitMs : null;
  return { waitMs, busy: "reason" in value && value.reason === "overloaded" };
}

/**
 * Runs one request that has no saved parts of its own (the question-writing stage) and, when
 * Gemini answers with a short limit, pauses and runs it again instead of failing the exam.
 */
export async function retryWhenLimited<T>(
  run: () => Promise<T>,
  { onWait, maxPauses = 2, sleep = realSleep, now = Date.now, random = Math.random }: Timing & { onWait?: (until: number | null) => void; maxPauses?: number } = {},
): Promise<T> {
  for (let pause = 0; ; pause += 1) {
    try {
      return await run();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const wait = pauseLength(aiRetryAfterMs(error), pause + 1, random);
      if (!isShortLimit(message) || pause >= maxPauses || wait === null) throw error;
      onWait?.(now() + wait);
      await sleep(wait);
      onWait?.(null);
    }
  }
}

export type VisualRetry<B = unknown> = { blueprint: B; lectureLanguage: string; count: number; waitMs: number | null; pendingQuestionsJson?: string };
export const MAX_VISUAL_ROUNDS = 2;

/**
 * The exam's text questions exist, but Gemini asked for a pause while the visual questions (or the
 * photo checks for them) were made. Waits, asks only for the missing visual questions and adds
 * them; the text questions are never written again. Gives up after a bounded number of rounds.
 */
export async function completeExamVisuals<Q extends { question: string }, B>({
  questions, retry, ask, add, onWait, maxRounds = MAX_VISUAL_ROUNDS, sleep = realSleep, now = Date.now, random = Math.random,
}: Timing & {
  questions: Q[];
  retry: VisualRetry<B> | null | undefined;
  ask: (resume: { blueprint: B; lectureLanguage: string; count: number; avoid: string[]; pendingQuestionsJson?: string }) => Promise<{ questions: Q[]; visualRetry?: VisualRetry<B> | null; visualNotice?: string | null }>;
  add: (questions: Q[], extra: Q[]) => Q[];
  onWait?: (until: number | null) => void;
  maxRounds?: number;
}): Promise<{ questions: Q[]; missing: number; notice: string | null; retry: VisualRetry<B> | null }> {
  let pending = retry ?? null;
  let current = questions;
  let notice: string | null = null;
  for (let round = 0; pending && round < maxRounds; round += 1) {
    const wait = pauseLength(pending.waitMs, round, random);
    if (wait === null) break;
    onWait?.(now() + wait);
    await sleep(wait);
    onWait?.(null);
    const active = pending;
    try {
      const more = await ask({
        blueprint: pending.blueprint,
        lectureLanguage: pending.lectureLanguage,
        count: pending.count,
        ...(pending.pendingQuestionsJson ? { pendingQuestionsJson: pending.pendingQuestionsJson } : {}),
        avoid: current.map((question) => question.question.slice(0, 1000)).slice(0, 40),
      });
      const seen = new Set(current.map((item) => item.question.toLocaleLowerCase()));
      const fresh = more.questions.filter((item) => {
        const name = item.question.toLocaleLowerCase();
        if (seen.has(name)) return false;
        seen.add(name);
        return true;
      });
      current = add(current, fresh);
      const missing = Math.max(0, active.count - fresh.length);
      pending = more.visualRetry ?? (missing ? { blueprint: active.blueprint, lectureLanguage: active.lectureLanguage, count: missing, waitMs: null } : null);
      notice = more.visualNotice ?? null;
      if (notice && !isShortLimit(notice) && stopsWholeRun(notice)) break;
    } catch (error) {
      // Still limited: wait once more. Anything else ends the visual step; the exam itself is kept.
      notice = error instanceof Error ? error.message : "Could not finish the missing visuals. Your completed questions are kept.";
      if (!isShortLimit(error instanceof Error ? error.message : "")) break;
      pending = { ...active, waitMs: aiRetryAfterMs(error) };
    }
  }
  return { questions: current, missing: pending?.count ?? 0, notice, retry: pending };
}

type RunOptions = Timing & {
  prepare: () => Promise<PreparedMaterials>;
  /** Resolves when the part is saved, or with { status: "limited", waitMs } when Gemini asked for a pause. */
  analyse: (source: PreparedSource, batchIndex: number) => Promise<unknown>;
  onProgress?: (progress: PipelineProgress) => void;
  concurrency?: number;
};

export async function runMaterialPipeline({ prepare, analyse, onProgress, concurrency = 2, sleep = realSleep, now = Date.now, random = Math.random }: RunOptions): Promise<{
  prepared: PreparedMaterials;
  problems: SourceProblem[];
}> {
  const progress: PipelineProgress = {
    stage: "reading",
    sourceCount: 0,
    reusedSources: 0,
    sourcesDone: 0,
    sourcesToAnalyse: 0,
    partsDone: 0,
    partsTotal: 0,
    currentTitle: "",
    problems: [],
    waitingUntil: null,
    paced: false,
  };
  const report = () => onProgress?.({ ...progress, problems: [...progress.problems] });
  report();

  const prepared = await prepare();
  progress.stage = "extracting";
  progress.sourceCount = prepared.sources.length;
  progress.problems = prepared.sources.flatMap((source) => (source.problem ? [{ title: source.title, reason: source.problem }] : []));
  report();

  if (prepared.mode === "direct") {
    progress.stage = "writing";
    report();
    return { prepared, problems: progress.problems };
  }

  const usable = prepared.sources.filter((source) => !source.problem);
  const work = usable.filter((source) => source.pendingBatches.length > 0);
  progress.stage = "analysing";
  progress.reusedSources = usable.length - work.length;
  progress.sourcesToAnalyse = work.length;
  progress.partsTotal = work.reduce((total, source) => total + source.pendingBatches.length, 0);
  report();

  type Task = { source: PreparedSource; batchIndex: number; pauses: number };
  const queue: Task[] = work.flatMap((source) => source.pendingBatches.map((batchIndex) => ({ source, batchIndex, pauses: 0 })));
  const failed = new Set<string>();
  const remaining = new Map(work.map((source) => [source.key, source.pendingBatches.length]));
  let fatal: Error | null = null;
  let pausedUntil = 0;
  let nextSlot = 0;
  let paused = 0;
  let streak = 0;
  let workers = Math.max(1, Math.min(concurrency, queue.length));

  /** Waits out a pause and, once slowed down, the gap after the previous request. */
  async function waitForTurn() {
    while (!fatal) {
      const current = now();
      const start = Math.max(current, pausedUntil, progress.paced ? nextSlot : 0);
      if (start <= current) {
        nextSlot = current + PACED_GAP_MS;
        break;
      }
      await sleep(start - current);
    }
    if (progress.waitingUntil !== null && now() >= pausedUntil) {
      progress.waitingUntil = null;
      report();
    }
  }

  /** Gemini asked for a pause: the part goes back to the front of the queue and the whole run slows down. */
  function pauseFor(task: Task, askedMs: number | null, busy: boolean) {
    const wait = pauseLength(askedMs, streak, random);
    const current = now();
    const until = wait === null ? 0 : current + wait;
    const added = Math.max(0, until - Math.max(pausedUntil, current));
    if (wait === null || task.pauses >= MAX_PAUSES_PER_PART || paused + added > MAX_TOTAL_PAUSE_MS) {
      // Say what actually kept happening: a busy service is not the student's key being limited.
      fatal = new Error(aiFailureMessage(busy ? "overloaded" : "still_limited"));
      return;
    }
    task.pauses += 1;
    streak += 1;
    paused += added;
    pausedUntil = Math.max(pausedUntil, until);
    progress.paced = true;
    progress.waitingUntil = pausedUntil;
    queue.unshift(task);
    report();
  }

  function finish(task: Task) {
    progress.partsDone += 1;
    const left = (remaining.get(task.source.key) ?? 1) - 1;
    remaining.set(task.source.key, left);
    if (left === 0) progress.sourcesDone += 1;
    report();
  }

  async function worker() {
    while (!fatal) {
      // Once slowed down, a single worker carries on so parts go out one at a time.
      if (progress.paced && workers > 1) break;
      const task = queue.shift();
      if (!task) break;
      if (failed.has(task.source.key)) {
        finish(task);
        continue;
      }
      await waitForTurn();
      if (fatal) break;
      progress.currentTitle = task.source.title;
      report();
      try {
        const limited = limitedAnswer(await analyse(task.source, task.batchIndex));
        if (limited) {
          pauseFor(task, limited.waitMs, limited.busy);
          continue;
        }
        streak = 0;
      } catch (error) {
        const reason = error instanceof Error && error.message ? error.message : "It could not be analysed.";
        if (stopsWholeRun(reason)) {
          fatal = error instanceof Error ? error : new Error(reason);
          break;
        }
        if (isShortLimit(reason)) {
          pauseFor(task, aiRetryAfterMs(error), aiFailureKindFromMessage(reason) === "overloaded");
          continue;
        }
        failed.add(task.source.key);
        progress.problems.push({ title: task.source.title, reason });
      }
      finish(task);
    }
    workers -= 1;
  }

  await Promise.all(Array.from({ length: workers }, () => worker()));
  if (fatal) throw fatal;

  if (usable.length > 0 && failed.size === usable.length) {
    throw new Error(progress.problems.find((problem) => failed.size > 0 && problem.reason)?.reason ?? "The selected materials could not be analysed.");
  }

  progress.stage = "writing";
  progress.currentTitle = "";
  progress.waitingUntil = null;
  report();
  return { prepared, problems: progress.problems };
}
