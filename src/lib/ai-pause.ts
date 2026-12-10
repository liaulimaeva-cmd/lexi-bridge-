// Browser-safe pause-and-continue for single Gemini requests (notes, practice, study tools,
// visuals, scanned uploads). A short limit or a busy service pauses, shows a countdown and
// repeats the same request; anything else, or a limit that keeps returning, is reported as it is.
import { PACED_GAP_MS, isShortLimit, pauseLength } from "@/lib/exam-pipeline";
import { aiRetryAfterMs } from "@/lib/ai-errors";

/** Pauses before a request is given up: about 20, 30 and 45 seconds, which outlasts a per-minute limit. */
export const MAX_AI_PAUSES = 3;
/** After a limit, requests from this browser stay spaced out for this long. */
export const PACED_FOR_MS = 2 * 60_000;

export type AiPause = { until: number; label: string };
type Timing = { sleep?: (ms: number) => Promise<void>; now?: () => number; random?: () => number };

const waits = new Map<symbol, AiPause>();
const listeners = new Set<() => void>();
let snapshot: AiPause | null = null;
let pacedUntil = 0;
let nextSlot = 0;

function publish() {
  // With several requests paused at once, show the one that continues last.
  snapshot = [...waits.values()].reduce<AiPause | null>((latest, wait) => (!latest || wait.until > latest.until ? wait : latest), null);
  listeners.forEach((listener) => listener());
}

export function subscribeAiPause(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The pause currently in progress, or null. Stable between changes, so it can back useSyncExternalStore. */
export function getAiPause(): AiPause | null {
  return snapshot;
}

/** Forget pauses and pacing (tests). */
export function resetAiPause() {
  waits.clear();
  pacedUntil = 0;
  nextSlot = 0;
  publish();
}

const realSleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Runs one Gemini-backed request. On a short limit it waits, then runs the same request again,
 * at most `maxPauses` times; after a limit, later requests are spaced a few seconds apart.
 * `run` must be safe to repeat: it is only repeated when the previous try failed at Gemini.
 */
export async function continueAfterPause<T>(
  run: () => Promise<T>,
  { label = "Your request", maxPauses = MAX_AI_PAUSES, sleep = realSleep, now = Date.now, random = Math.random }: Timing & { label?: string; maxPauses?: number } = {},
): Promise<T> {
  for (let pause = 0; ; pause += 1) {
    const current = now();
    const start = current < pacedUntil ? Math.max(current, nextSlot) : current;
    nextSlot = start + PACED_GAP_MS;
    if (start > current) await sleep(start - current);
    try {
      return await run();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const wait = pauseLength(aiRetryAfterMs(error), pause, random);
      if (!isShortLimit(message) || pause >= maxPauses || wait === null) throw error;
      const id = Symbol(label);
      const until = now() + wait;
      pacedUntil = until + PACED_FOR_MS;
      nextSlot = Math.max(nextSlot, until);
      waits.set(id, { until, label });
      publish();
      try {
        await sleep(wait);
      } finally {
        waits.delete(id);
        publish();
      }
    }
  }
}
