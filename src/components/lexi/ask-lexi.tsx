// Ask Lexi: the one tutor panel, the always-available button and the "Ask Lexi" action on
// selected text. Screens only describe their context (useLexiPage / AskLexiButton).
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircleQuestion, RefreshCw, RotateCcw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { askLexi } from "@/lib/academic.functions";
import { continueAfterPause } from "@/lib/ai-pause";
import {
  LEXI_LIMITS,
  addLexiMessage,
  buildLexiRequest,
  clearLexiConversation,
  clearLexiFocus,
  closeLexi,
  effectiveLexiContext,
  getLexiServerState,
  getLexiState,
  openLexi,
  quickActionsFor,
  setLexiPage,
  subscribeLexi,
  type LexiContext,
} from "@/lib/ask-lexi";
import { useLanguagePreference } from "./language-preferences";

const useLexi = () => useSyncExternalStore(subscribeLexi, getLexiState, getLexiServerState);

/** A screen's own details for Lexi (course, lecture, topic, limits). Pass a memo-friendly primitive list via `key`. */
export function useLexiPage(page: Partial<LexiContext> | null) {
  const key = JSON.stringify(page);
  useEffect(() => {
    setLexiPage(key === "null" ? null : (JSON.parse(key) as Partial<LexiContext>));
    return () => setLexiPage(null);
  }, [key]);
}

/** A contextual "Ask Lexi" action for one item (a question, a term, a concept…). */
export function AskLexiButton({
  context,
  quote,
  label = "Ask Lexi",
  className = "",
}: {
  context: Partial<LexiContext>;
  quote?: string;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`lexi-inline ${className}`}
      onClick={() => openLexi({ context, ...(quote ? { selection: quote } : {}) })}
    >
      <MessageCircleQuestion size={14} aria-hidden /> {label}
    </button>
  );
}

type Spot = { top: number; left: number; text: string; surrounding: string };

/** Shows "Ask Lexi" next to text the student selects inside the study area. The selection itself is left alone. */
function SelectionAction() {
  const [spot, setSpot] = useState<Spot | null>(null);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? "";
      const active = document.activeElement;
      if (
        !selection ||
        selection.rangeCount === 0 ||
        selection.isCollapsed ||
        text.length < 2 ||
        (active instanceof HTMLElement && active.matches("input, textarea, select, [contenteditable='true']"))
      ) {
        setSpot(null);
        return;
      }
      const node = selection.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      if (!element || !element.closest(".content") || element.closest("input, textarea")) {
        setSpot(null);
        return;
      }
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setSpot(null);
        return;
      }
      // Touch devices show their own copy menu above the selection, so the action goes below it there.
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const top = touch ? Math.min(window.innerHeight - 52, rect.bottom + 10) : Math.max(8, rect.top - 44);
      const left = Math.min(window.innerWidth - 132, Math.max(8, rect.left + rect.width / 2 - 60));
      const block = element.closest("p, li, h1, h2, h3, h4, blockquote, td, article, section");
      setSpot({
        top,
        left,
        text: text.slice(0, LEXI_LIMITS.selection),
        surrounding: (block?.textContent ?? "").trim().slice(0, LEXI_LIMITS.surrounding),
      });
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    document.addEventListener("selectionchange", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  if (!spot) return null;
  return (
    <button
      type="button"
      className="lexi-select"
      style={{ top: spot.top, left: spot.left }}
      // Keeps the highlighted text selected while the button is pressed.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        openLexi({ selection: spot.text, surrounding: spot.surrounding });
        setSpot(null);
      }}
    >
      <MessageCircleQuestion size={15} aria-hidden /> Ask Lexi
    </button>
  );
}

export function AskLexi() {
  const lexi = useLexi();
  const { nativeLanguage } = useLanguagePreference();
  const ask = useServerFn(askLexi);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement | null>(null);
  const input = useRef<HTMLTextAreaElement | null>(null);
  const context = effectiveLexiContext(lexi);
  const quote = lexi.focus.selection ?? "";
  const focusDetail = lexi.focus.context?.details?.[0];
  const hasFocus = Boolean(quote || focusDetail);

  useEffect(() => {
    setError("");
    setSending(false);
  }, [lexi.thread]);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [lexi.messages.length, sending, error]);
  useEffect(() => {
    if (!lexi.open) return;
    // Typing focus only when nothing is selected, so a selection (and the phone keyboard) is left alone.
    if (!quote) input.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeLexi();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lexi.open, quote]);

  const request = useCallback(async () => {
    const current = getLexiState();
    const thread = current.thread;
    setSending(true);
    setError("");
    try {
      const area = document.querySelector(".content");
      const payload = buildLexiRequest({
        context: effectiveLexiContext(current),
        focus: current.focus,
        language: nativeLanguage,
        messages: current.messages,
        pageText: area instanceof HTMLElement ? area.innerText : "",
      });
      const result = await continueAfterPause(() => ask({ data: payload }), { label: "Lexi's answer" });
      if (getLexiState().thread !== thread) return;
      addLexiMessage({ role: "lexi", text: result.answer });
    } catch (err) {
      if (getLexiState().thread !== thread) return;
      setError(err instanceof Error && err.message ? err.message : "Lexi could not answer. Please try again.");
    } finally {
      if (getLexiState().thread === thread) setSending(false);
    }
  }, [ask, nativeLanguage]);

  const send = (text: string) => {
    const clean = text.trim().slice(0, LEXI_LIMITS.message);
    if (!clean || sending) return;
    // After a failed answer the unanswered question is still last: ask again instead of adding it twice.
    const last = lexi.messages[lexi.messages.length - 1];
    if (!(error && last?.role === "student" && last.text === clean)) addLexiMessage({ role: "student", text: clean });
    setDraft("");
    void request();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send(draft);
    }
  };

  const where = [context.section, context.lecture ?? context.course ?? context.topic].filter(Boolean).join(" · ");
  const actions = quickActionsFor(context, hasFocus, lexi.messages);

  return (
    <>
      <SelectionAction />
      {!lexi.open && (
        <button
          type="button"
          className="lexi-launcher"
          onClick={() => openLexi()}
          aria-label="Ask Lexi, your personal AI study companion"
        >
          <MessageCircleQuestion size={19} aria-hidden /> <span>Ask Lexi</span>
        </button>
      )}
      {lexi.open && (
        <aside className="lexi-panel" role="dialog" aria-label="Ask Lexi">
          <header className="lexi-head">
            <span className="lexi-mark" aria-hidden>
              <MessageCircleQuestion size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <h2>Ask Lexi</h2>
              <p className="small">Your Personal AI Study Companion.</p>
            </div>
            {lexi.messages.length > 0 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Start a new conversation"
                title="Start a new conversation"
                onClick={clearLexiConversation}
              >
                <RotateCcw size={16} />
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label="Close Ask Lexi" onClick={closeLexi}>
              <X size={18} />
            </Button>
          </header>

          <div className="lexi-context">
            <p className="small truncate" title={where}>
              About: {where}
            </p>
            {hasFocus && (
              <div className="lexi-quote">
                <p>{quote || `${focusDetail?.label}: ${focusDetail?.text}`}</p>
                {lexi.messages.length === 0 && (
                  <button type="button" aria-label="Remove this reference" onClick={clearLexiFocus}>
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lexi-messages" aria-live="polite">
            {lexi.messages.length === 0 && (
              <p className="lexi-hello">
                {hasFocus
                  ? "What would you like to know about this? Pick a suggestion or write your own question."
                  : `Ask anything about ${context.lecture ?? context.topic ?? "what you are studying here"}. You can also highlight any text on the page and choose “Ask Lexi”.`}
                <span className="small block mt-2">
                  Ask Lexi in any language. Responses automatically match your language.
                </span>
              </p>
            )}
            {lexi.messages.map((message, index) => (
              <div key={index} className={`lexi-message ${message.role}`}>
                {message.role === "lexi" ? <ReactMarkdown>{message.text}</ReactMarkdown> : <p>{message.text}</p>}
              </div>
            ))}
            {sending && (
              <div className="lexi-message lexi lexi-typing" role="status">
                <span />
                <span />
                <span />
                <span className="sr-only">Lexi is writing an answer</span>
              </div>
            )}
            {error && !sending && (
              <div className="lexi-error" role="alert">
                <p>{error}</p>
                <Button size="sm" variant="outline" onClick={() => void request()}>
                  <RefreshCw size={14} /> Try again
                </Button>
              </div>
            )}
            <div ref={end} />
          </div>

          {!sending && !error && (
            <div className="lexi-actions">
              {actions.map((action) => (
                <button key={action.label} type="button" onClick={() => send(action.prompt)}>
                  {action.label}
                </button>
              ))}
            </div>
          )}

          <form className="lexi-form" onSubmit={submit}>
            <label htmlFor="lexi-input" className="sr-only">
              Your question for Lexi
            </label>
            <textarea
              id="lexi-input"
              ref={input}
              rows={2}
              value={draft}
              maxLength={LEXI_LIMITS.message}
              placeholder="Ask a question…"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <Button type="submit" size="icon" aria-label="Send" disabled={sending || !draft.trim()}>
              <Send size={17} />
            </Button>
          </form>
        </aside>
      )}
    </>
  );
}
