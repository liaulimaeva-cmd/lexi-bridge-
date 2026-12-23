import { useCallback, useEffect, useRef, useState } from "react";
import { clearDraft, writeDraft } from "@/lib/work-drafts";

export type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Keeps the latest value on this device. Changes that arrive close together are written once,
 * always with the newest value, and the write is forced when the page is hidden, closed or left.
 * A null key means "not ready yet" (nothing is written or removed); a null value removes the draft.
 */
export function useAutosave<T>(key: string | null, value: T | null, delay = 400) {
  const [state, setState] = useState<SaveState>("idle");
  const latest = useRef({ key, value });
  latest.current = { key, value };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const current = latest.current;
    if (!current.key || !dirty.current) return;
    if (current.value === null) {
      clearDraft(current.key);
      dirty.current = false;
      setState("idle");
      return;
    }
    if (writeDraft(current.key, current.value)) {
      dirty.current = false;
      setState("saved");
    } else {
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (!key) return;
    dirty.current = true;
    if (value === null) {
      flush();
      return;
    }
    setState((current) => (current === "error" ? current : "saving"));
    if (timer.current === null) timer.current = setTimeout(flush, delay);
  }, [key, value, delay, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [flush]);

  const retry = useCallback(() => {
    dirty.current = true;
    flush();
  }, [flush]);

  return { state, retry };
}
