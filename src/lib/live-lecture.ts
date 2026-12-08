export function normalizeTranscriptSegment(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Append a final Deepgram segment without repeating reconnect overlap. */
export function appendTranscriptSegment(existing: string, incoming: string): string {
  const previous = normalizeTranscriptSegment(existing);
  const next = normalizeTranscriptSegment(incoming);
  if (!next) return previous;
  if (!previous) return next;
  if (previous === next || previous.endsWith(` ${next}`)) return previous;

  const previousWords = previous.split(" ");
  const nextWords = next.split(" ");
  const maximumOverlap = Math.min(30, previousWords.length, nextWords.length - 1);
  for (let size = maximumOverlap; size >= 2; size -= 1) {
    const ending = previousWords.slice(-size).join(" ").toLocaleLowerCase();
    const beginning = nextWords.slice(0, size).join(" ").toLocaleLowerCase();
    if (ending === beginning) {
      return `${previous} ${nextWords.slice(size).join(" ")}`.trim();
    }
  }
  return `${previous} ${next}`;
}

export function connectionNeedsReconnect(readyState: number | undefined): boolean {
  return readyState !== 1;
}
