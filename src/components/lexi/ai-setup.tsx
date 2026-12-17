import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, CircleCheck, ExternalLink, Eye, EyeOff, Mic, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuthUser } from "@/hooks/use-student";
import { getDeepgramConnectionStatus, validateDeepgramKey } from "@/lib/deepgram.functions";
import { addGeminiKey, listGeminiKeys } from "@/lib/gemini-keys.functions";
import { isSetupDone, markSetupDone } from "@/lib/onboarding";
import { Brand } from "./shell";

type Note = { ok: boolean; text: string };
type Service = "deepgram" | "gemini";

const UNAVAILABLE = "We could not check this key right now. Please try again, or skip and add it later in Settings.";

function KeyField({
  id, icon, title, description, about, placeholder, value, onChange, connected, note, disabled, helpTitle, help,
}: {
  id: string; icon: ReactNode; title: string; description: string; about: string; placeholder: string;
  value: string; onChange: (value: string) => void; connected: boolean; note: Note | null; disabled: boolean;
  helpTitle: string; help: ReactNode;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <section className="setup-service" aria-labelledby={`${id}-title`}>
      <div className="setup-service-head">
        <span className="setup-service-icon">{icon}</span>
        <div className="min-w-0">
          <h2 id={`${id}-title`}>{title}</h2>
          <p>{description}</p>
        </div>
        {connected && (
          <span className="setup-connected"><CircleCheck size={14} /> Connected</span>
        )}
      </div>
      <p className="setup-about">{about}</p>
      <div className="field">
        <label htmlFor={id}>{connected ? `${title} (already connected, leave empty to keep it)` : title}</label>
        <div className="setup-input">
          <input
            id={id}
            type={visible ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={placeholder}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
          <button type="button" onClick={() => setVisible((v) => !v)} aria-label={visible ? `Hide ${title}` : `Show ${title}`} aria-pressed={visible}>
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      {note && (
        <p className={`setup-note ${note.ok ? "setup-note-ok" : "setup-note-error"}`} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
      <details className="setup-help">
        <summary>{helpTitle}</summary>
        {help}
      </details>
    </section>
  );
}

export function AiSetup() {
  const navigate = useNavigate();
  const { data: user } = useAuthUser();
  const userId = user?.id;
  const [deepgramKey, setDeepgramKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [connected, setConnected] = useState<Record<Service, boolean>>({ deepgram: false, gemini: false });
  const [notes, setNotes] = useState<Record<Service, Note | null>>({ deepgram: null, gemini: null });
  const [formNote, setFormNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);

  // Students who connected both services before this step existed are not asked again.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void Promise.all([
      getDeepgramConnectionStatus().then((r) => r.connected).catch(() => false),
      listGeminiKeys().then((r) => r.keys.length > 0).catch(() => false),
    ]).then(async ([deepgram, gemini]) => {
      if (!active) return;
      setConnected({ deepgram, gemini });
      if (deepgram && gemini && !isSetupDone(user)) {
        await markSetupDone(userId);
        if (active) await navigate({ to: "/dashboard", replace: true });
      }
    });
    return () => {
      active = false;
    };
    // The check runs once per student, not on every account refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  async function leave() {
    if (!userId) return;
    setBusy(true);
    await markSetupDone(userId);
    await navigate({ to: "/dashboard", replace: true });
  }

  async function saveDeepgram(apiKey: string): Promise<Note> {
    try {
      const result = await validateDeepgramKey({ data: { apiKey } });
      return { ok: result.success, text: result.success ? "Deepgram is connected." : result.message };
    } catch {
      return { ok: false, text: UNAVAILABLE };
    }
  }

  async function saveGemini(apiKey: string): Promise<Note> {
    if (apiKey.length < 20 || /\s/.test(apiKey)) return { ok: false, text: "Please paste the whole Gemini API key, without spaces." };
    try {
      const result = await addGeminiKey({ data: { label: "Primary", apiKey, projectLabel: "" } });
      return { ok: result.success, text: result.success ? "Gemini is connected." : result.message };
    } catch {
      return { ok: false, text: UNAVAILABLE };
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !userId) return;
    if (finished) return void leave();
    const deepgram = deepgramKey.trim();
    const gemini = geminiKey.trim();
    if (!deepgram && !gemini) {
      setFormNote("Paste at least one key to save, or choose Skip for Now.");
      return;
    }
    setBusy(true);
    setFormNote("");
    setNotes({ deepgram: null, gemini: null });
    const [deepgramNote, geminiNote] = await Promise.all([
      deepgram ? saveDeepgram(deepgram) : null,
      gemini ? saveGemini(gemini) : null,
    ]);
    setNotes({ deepgram: deepgramNote, gemini: geminiNote });
    setConnected((current) => ({
      deepgram: current.deepgram || Boolean(deepgramNote?.ok),
      gemini: current.gemini || Boolean(geminiNote?.ok),
    }));
    // A saved key leaves the screen straight away; a rejected one stays for correcting.
    if (deepgramNote?.ok) setDeepgramKey("");
    if (geminiNote?.ok) setGeminiKey("");
    const failed = [deepgramNote, geminiNote].some((note) => note && !note.ok);
    if (!failed) {
      await markSetupDone(userId);
      setFinished(true);
    } else {
      setFormNote("One key was not saved. Correct it and save again, or choose Skip for Now and add it later in Settings.");
    }
    setBusy(false);
  }

  return (
    <main className="setup-page">
      <div className="setup-card">
        <Brand />
        <p className="setup-step">Step 3 of 3 · Almost ready</p>
        <h1>Set Up Your AI Experience</h1>
        <p className="sub">Connect your AI services to unlock the full learning experience with Lexi Bridge.</p>
        <p className="setup-lead">
          Both are optional. Connect one, both, or skip this step: you can add or change them any time in Settings.
        </p>
        <form onSubmit={submit} noValidate>
          <KeyField
            id="deepgram-key"
            icon={<Mic size={18} />}
            title="Deepgram API Key"
            description="Used for live lecture transcription and speech recognition."
            about="Deepgram listens to your lecture and turns speech into text while your professor is talking."
            placeholder="Paste your Deepgram key"
            value={deepgramKey}
            onChange={setDeepgramKey}
            connected={connected.deepgram}
            note={notes.deepgram}
            disabled={busy || finished}
            helpTitle="How to get a Deepgram API key?"
            help={
              <ol>
                <li>Open the Deepgram Console and create a free account.</li>
                <li>Choose <strong>API Keys</strong>, then <strong>Create a New API Key</strong>.</li>
                <li>Copy the key straight away (it is shown only once) and paste it here.</li>
                <li>
                  <a href="https://console.deepgram.com/" target="_blank" rel="noreferrer">
                    Open Deepgram Console <ExternalLink size={12} />
                  </a>
                </li>
              </ol>
            }
          />
          <KeyField
            id="gemini-key"
            icon={<Sparkles size={18} />}
            title="Gemini API Key"
            description="Powers Ask Lexi, AI Notes, Mock Tests, and other AI-powered study tools."
            about="Gemini is Google's AI. Lexi Bridge uses it to explain terms, write notes and build practice questions from your lectures."
            placeholder="Paste your Gemini key"
            value={geminiKey}
            onChange={setGeminiKey}
            connected={connected.gemini}
            note={notes.gemini}
            disabled={busy || finished}
            helpTitle="How to get a Gemini API key?"
            help={
              <ol>
                <li>Open Google AI Studio and sign in with your Google account.</li>
                <li>Choose <strong>Get API key</strong>, then <strong>Create API key</strong>.</li>
                <li>Copy the key and paste it here.</li>
                <li>
                  <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">
                    Open Google AI Studio <ExternalLink size={12} />
                  </a>
                </li>
              </ol>
            }
          />
          {formNote && <p className="setup-note setup-note-error" role="alert">{formNote}</p>}
          <p className="setup-privacy">Your keys are encrypted before they are saved and are never shown again in full.</p>
          <div className="setup-actions">
            <Button type="submit" size="lg" disabled={busy || !userId}>
              {busy ? "Checking…" : finished ? "Continue to Lexi Bridge" : "Save and Continue"}
              <ArrowRight />
            </Button>
            {!finished && (
              <Button type="button" variant="ghost" size="lg" onClick={() => void leave()} disabled={busy || !userId}>
                Skip for Now
              </Button>
            )}
          </div>
        </form>
      </div>
    </main>
  );
}
