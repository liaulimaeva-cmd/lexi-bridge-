
import { useEffect, useState } from "react";
import {
  validateDeepgramKey,
  getDeepgramConnectionStatus,
} from "@/lib/deepgram.functions";
import {
  validateGeminiKey,
  getGeminiConnectionStatus,
} from "@/lib/gemini.functions";
import { Link } from "@tanstack/react-router";
import {
  Save,
  CircleHelp,
  ArrowRight,
  ShieldCheck,
  Mail,
  BookOpen,
  LogOut,
  ExternalLink,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { NativeLanguageSelect } from "./language-preferences";
import {
  useProfile,
  useSignOut,
  useUpdateProfile,
} from "@/hooks/use-student";
import { initials } from "@/lib/auth-helpers";
import {
  isNativeLanguage,
  type NativeLanguage,
} from "@/lib/languages";

type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  native_language: string | null;
  english_level: string | null;
  korean_level: string | null;
};

function ProfileForm({ profile }: { profile: ProfileRow }) {
  const update = useUpdateProfile();
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [englishLevel, setEnglishLevel] = useState(
  profile.english_level ?? "",
);
const [koreanLevel, setKoreanLevel] = useState(
  profile.korean_level ?? "",
);
  const [language, setLanguage] = useState<NativeLanguage>(
    profile.native_language &&
      isNativeLanguage(profile.native_language)
      ? profile.native_language
      : "English",
  );
  const [notice, setNotice] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  return (
    <form
      className="panel"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();

        if (fullName.trim().length === 0) {
          setNotice({
            kind: "error",
            text: "Please enter your full name.",
          });
          return;
        }

        setNotice(null);

        update.mutate(
  {
    id: profile.id,
    fullName,
    nativeLanguage: language,
    englishLevel: englishLevel || null,
    koreanLevel: koreanLevel || null,
  },
          {
            onSuccess: () =>
              setNotice({
                kind: "success",
                text: "Your profile has been saved.",
              }),
            onError: () =>
              setNotice({
                kind: "error",
                text: "We could not save your changes. Please try again.",
              }),
          },
        );
      }}
    >
      <h2>Profile information</h2>

      <div className="flex items-center gap-4 mt-6 mb-7">
        <span className="avatar size-14 text-lg">
          {initials(profile.full_name || profile.email)}
        </span>

        <div>
          <h3>{profile.full_name || "Student"}</h3>
          <p className="small mt-1">{profile.email}</p>
        </div>
      </div>

      <div className="field">
        <label htmlFor="full-name">Full name</label>
        <input
          id="full-name"
          autoComplete="name"
          value={fullName}
          onChange={(e) => {
            setFullName(e.target.value);
            setNotice(null);
          }}
          required
        />
      </div>

      <div className="field">
        <label htmlFor="profile-email">Email address</label>
        <input
          id="profile-email"
          type="email"
          value={profile.email ?? ""}
          readOnly
          disabled
        />
        <p className="small mt-2">
          Your email is the address you log in with.
        </p>
      </div>

      <h2 className="border-t pt-6 mb-5">
        Language preferences
      </h2>


      <NativeLanguageSelect
        id="preferred-native"
        label="Preferred native language"
        value={language}
        onChange={(next) => {
          setLanguage(next);
          setNotice(null);
        }}
      />

      <div className="field mt-5">
        <label htmlFor="english-level">English proficiency</label>
        <select
          id="english-level"
          value={englishLevel}
          onChange={(e) => {
            setEnglishLevel(e.target.value);
            setNotice(null);
          }}
        >
          <option value="">Not set</option>
          <option value="A1">A1 – Beginner</option>
          <option value="A2">A2 – Elementary</option>
          <option value="B1">B1 – Intermediate</option>
          <option value="B2">B2 – Upper intermediate</option>
          <option value="C1">C1 – Advanced</option>
          <option value="C2">C2 – Proficient</option>
        </select>
      </div>

      <div className="field mt-5">
        <label htmlFor="korean-level">Korean proficiency</label>
        <select
          id="korean-level"
          value={koreanLevel}
          onChange={(e) => {
            setKoreanLevel(e.target.value);
            setNotice(null);
          }}
        >
          <option value="">Not set</option>
          <option value="1급">1급</option>
          <option value="2급">2급</option>
          <option value="3급">3급</option>
          <option value="4급">4급</option>
          <option value="5급">5급</option>
          <option value="6급">6급</option>
        </select>
      </div>

      <Button type="submit" disabled={update.isPending}>

        <Save />
        {update.isPending ? "Saving…" : "Save changes"}
      </Button>

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`empty-note mt-4 ${
            notice.kind === "error" ? "auth-error" : ""
          }`}
        >
          {notice.text}
        </p>
      )}
    </form>
  );
}

function DeepgramInstructions() {
  return (
    <details className="mt-4 border rounded-xl p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
        <span className="flex items-center gap-2">
          <BookOpen size={17} />
          How to get a Deepgram API Key
        </span>
        <ChevronDown size={18} className="shrink-0" />
      </summary>

      <div className="mt-4 space-y-4 text-sm leading-relaxed">
        <p>
          Follow these steps to create your own Deepgram account
          and connect it to Lexi Bridge. You do not need any
          programming knowledge.
        </p>

        <div>
          <h4 className="font-semibold mb-2">
            Step 1. Create a Deepgram account
          </h4>
          <p>
            Open the official Deepgram website and create an
            account using your email address or an available
            sign-in option.
          </p>
          <a
            href="https://console.deepgram.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-2 text-primary underline"
          >
            Open Deepgram Console <ExternalLink size={13} />
          </a>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 2. Open your project
          </h4>
          <p>
            After signing in, Deepgram will create your first
            project automatically. Select that project if it
            is not already selected.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 3. Find API Keys
          </h4>
          <p>
            Open your project settings and find the
            <strong> API Keys </strong>
            section. Click
            <strong> Create a New API Key</strong>.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 4. Create your key
          </h4>
          <p>
            Enter a name that helps you recognize the key,
            for example:
            <strong> Lexi Bridge</strong>.
          </p>
          <p className="mt-2">
            Choose the Member permission level, or another
            permission level that allows the required API
            operations. Then create your key.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 5. Copy your API Key
          </h4>
          <p>
            Deepgram will show you the secret key. Copy it
            immediately and keep it somewhere safe. You may
            not be able to view the full key again.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 6. Connect Deepgram to Lexi Bridge
          </h4>
          <p>
            Return to this Settings page. Paste your key into
            the Deepgram API Key field and click
            <strong> Connect Deepgram</strong>.
          </p>
          <p className="mt-2">
            Wait for the confirmation message. If the
            connection is successful, Deepgram will appear
            as Connected.
          </p>
        </div>

        <div className="rounded-lg bg-muted/50 p-3">
          <p className="font-semibold mb-1">
            Important security tip
          </p>
          <p>
            Never share your API key with anyone or post it
            publicly. Your key is private, just like a password.
          </p>
        </div>

        <a
          href="https://developers.deepgram.com/docs/create-additional-api-keys"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline"
        >
          Read the official Deepgram guide
          <ExternalLink size={13} />
        </a>
      </div>
    </details>
  );
}

function GeminiInstructions() {
  return (
    <details className="mt-4 border rounded-xl p-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
        <span className="flex items-center gap-2">
          <BookOpen size={17} />
          How to get a Gemini API Key
        </span>
        <ChevronDown size={18} className="shrink-0" />
      </summary>

      <div className="mt-4 space-y-4 text-sm leading-relaxed">
        <p>
          Gemini is Google's AI technology. Lexi Bridge uses
          it to identify academic terms, explain vocabulary,
          and generate lecture notes and practice exercises.
        </p>

        <div>
          <h4 className="font-semibold mb-2">
            Step 1. Open Google AI Studio
          </h4>
          <p>
            Visit Google AI Studio. Sign in with your Google
            account. If you do not have a Google account,
            create one first.
          </p>
          <a
            href="https://aistudio.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-2 text-primary underline"
          >
            Open Google AI Studio <ExternalLink size={13} />
          </a>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 2. Open the API Keys page
          </h4>
          <p>
            Once you are signed in, find the
            <strong> Get API key </strong>
            or
            <strong> API Keys </strong>
            section in Google AI Studio.
          </p>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-2 text-primary underline"
          >
            Open the API Keys page <ExternalLink size={13} />
          </a>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 3. Create an API Key
          </h4>
          <p>
            Google AI Studio may automatically create a
            project and API key for new users. If you do not
            see a key, click
            <strong> Create API key</strong>.
          </p>
          <p className="mt-2">
            Follow the instructions on the screen to select
            or create a Google Cloud project.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 4. Copy your API Key
          </h4>
          <p>
            Copy the generated key. Keep it private and do
            not share it with other people.
          </p>
        </div>

        <div>
          <h4 className="font-semibold mb-2">
            Step 5. Connect Gemini to Lexi Bridge
          </h4>
          <p>
            Return to this Settings page. Paste your key into
            the Gemini API Key field and click
            <strong> Connect Gemini</strong>.
          </p>
          <p className="mt-2">
            Wait for the confirmation message. If the
            connection is successful, Gemini will appear
            as Connected.
          </p>
        </div>

        <div className="rounded-lg bg-muted/50 p-3">
          <p className="font-semibold mb-1">
            Important: Usage and billing
          </p>
          <p>
            Gemini API usage is subject to Google's pricing,
            free-tier limits, and availability. Check the
            current usage limits and billing information in
            Google AI Studio before using the service.
          </p>
        </div>

        <a
          href="https://ai.google.dev/gemini-api/docs/get-started"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary underline"
        >
          Read the official Gemini guide
          <ExternalLink size={13} />
        </a>
      </div>
    </details>
  );
}

export function Settings() {
  const { profile, isLoading, error } = useProfile();
  const signOut = useSignOut();

  const [deepgramKey, setDeepgramKey] = useState("");
  const [isCheckingDeepgram, setIsCheckingDeepgram] = useState(false);
  const [deepgramStatus, setDeepgramStatus] = useState<
    "idle" | "connected" | "error"
  >("idle");
  const [deepgramMessage, setDeepgramMessage] = useState("");
  const [isDeepgramConnected, setIsDeepgramConnected] = useState(false);
  const [isLoadingDeepgramStatus, setIsLoadingDeepgramStatus] =
    useState(true);

  const [geminiKey, setGeminiKey] = useState("");
  const [isCheckingGemini, setIsCheckingGemini] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState<
    "idle" | "connected" | "error"
  >("idle");
  const [geminiMessage, setGeminiMessage] = useState("");
  const [isGeminiConnected, setIsGeminiConnected] = useState(false);
  const [isLoadingGeminiStatus, setIsLoadingGeminiStatus] =
    useState(true);

  useEffect(() => {
    let cancelled = false;

    getDeepgramConnectionStatus()
      .then((result) => {
        if (!cancelled) {
          setIsDeepgramConnected(result.connected);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsDeepgramConnected(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDeepgramStatus(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    getGeminiConnectionStatus()
      .then((result) => {
        if (!cancelled) {
          setIsGeminiConnected(result.connected);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsGeminiConnected(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingGeminiStatus(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleDeepgramCheck() {
    if (!deepgramKey.trim()) {
      setDeepgramStatus("error");
      setDeepgramMessage("Please enter your Deepgram API key.");
      return;
    }

    setIsCheckingDeepgram(true);
    setDeepgramMessage("");

    try {
      const result = await validateDeepgramKey({
        data: { apiKey: deepgramKey },
      });

      setDeepgramStatus(result.success ? "connected" : "error");
      setIsDeepgramConnected(result.success);

      if (result.success) {
        setDeepgramKey("");
      }

      setDeepgramMessage(result.message);
    } catch {
      setDeepgramStatus("error");
      setDeepgramMessage(
        "We could not verify your API key. Please try again.",
      );
    } finally {
      setIsCheckingDeepgram(false);
    }
  }

  async function handleGeminiCheck() {
    if (!geminiKey.trim()) {
      setGeminiStatus("error");
      setGeminiMessage("Please enter your Gemini API key.");
      return;
    }

    setIsCheckingGemini(true);
    setGeminiMessage("");

    try {
      const result = await validateGeminiKey({
        data: { apiKey: geminiKey },
      });

      setGeminiStatus(result.success ? "connected" : "error");
      setIsGeminiConnected(result.success);

      if (result.success) {
        setGeminiKey("");
      }

      setGeminiMessage(result.message);
    } catch {
      setGeminiStatus("error");
      setGeminiMessage(
        "We could not verify your Gemini API key. Please try again.",
      );
    } finally {
      setIsCheckingGemini(false);
    }
  }

  return (
    <Shell title="Settings">
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p className="sub">
            A learning experience that feels like you.
          </p>
        </div>
      </div>

      <div className="two-columns">
        {profile ? (
          <ProfileForm key={profile.id} profile={profile} />
        ) : (
          <section className="panel">
            <h2>Profile information</h2>
            <p
              className={`empty-note mt-4 ${
                isLoading ? "" : "auth-error"
              }`}
              role="status"
            >
              {isLoading
                ? "Loading your profile…"
                : error
                  ? "We could not load your profile. Please refresh the page."
                  : "No profile was found for this account."}
            </p>
          </section>
        )}

        <div>
          <section className="panel">
            <h2>AI Integrations</h2>
            <p className="sub text-xs">Connection status</p>

            <div className="field mt-5">
              <label htmlFor="deepgram-key">
                Deepgram API Key
              </label>
              <input
                id="deepgram-key"
                type="password"
                autoComplete="off"
                placeholder="Paste your Deepgram API key"
                value={deepgramKey}
                onChange={(e) => {
                  setDeepgramKey(e.target.value);
                  setDeepgramStatus("idle");
                  setDeepgramMessage("");
                }}
              />
              <p className="small mt-2">
                Use your own Deepgram API key to enable live
                lecture transcription.
              </p>
            </div>

            <DeepgramInstructions />

            <Button
              type="button"
              className="mt-3"
              onClick={() => void handleDeepgramCheck()}
              disabled={
                isCheckingDeepgram || !deepgramKey.trim()
              }
            >
              {isCheckingDeepgram
                ? "Checking…"
                : "Connect Deepgram"}
            </Button>

            {deepgramMessage && (
              <p
                className={`empty-note mt-3 ${
                  deepgramStatus === "error"
                    ? "auth-error"
                    : ""
                }`}
                role={
                  deepgramStatus === "error"
                    ? "alert"
                    : "status"
                }
              >
                {deepgramMessage}
              </p>
            )}

            <div className="field mt-7">
              <label htmlFor="gemini-key">
                Gemini API Key
              </label>
              <input
                id="gemini-key"
                type="password"
                autoComplete="off"
                placeholder="Paste your Gemini API key"
                value={geminiKey}
                onChange={(e) => {
                  setGeminiKey(e.target.value);
                  setGeminiStatus("idle");
                  setGeminiMessage("");
                }}
              />
              <p className="small mt-2">
                Use your own Gemini API key to generate lecture
                notes and understand academic terminology.
              </p>
            </div>

            <GeminiInstructions />

            <Button
              type="button"
              className="mt-3"
              onClick={() => void handleGeminiCheck()}
              disabled={
                isCheckingGemini || !geminiKey.trim()
              }
            >
              {isCheckingGemini
                ? "Checking…"
                : "Connect Gemini"}
            </Button>

            {geminiMessage && (
              <p
                className={`empty-note mt-3 ${
                  geminiStatus === "error"
                    ? "auth-error"
                    : ""
                }`}
                role={
                  geminiStatus === "error"
                    ? "alert"
                    : "status"
                }
              >
                {geminiMessage}
              </p>
            )}

            <div className="border-t mt-7 pt-5">
              {[
                {
                  name: "Deepgram",
                  desc: "Live lecture transcription",
                  on: isLoadingDeepgramStatus
                    ? null
                    : isDeepgramConnected,
                },
                {
                  name: "Gemini",
                  desc: "Lecture notes and language understanding",
                  on: isLoadingGeminiStatus
                    ? null
                    : isGeminiConnected,
                },
                {
                  name: "Student accounts",
                  desc: "Login and saved profile",
                  on: true,
                },
              ].map((i) => (
                <div
                  className="integration-row"
                  key={i.name}
                >
                  <div>
                    <h3>{i.name}</h3>
                    <p className="small mt-2">{i.desc}</p>
                  </div>

                  {i.on === null ? (
                    <span className="badge bg-muted text-muted-foreground">
                      Checking...
                    </span>
                  ) : i.on ? (
                    <span className="badge">Connected</span>
                  ) : (
                    <span className="badge bg-muted text-muted-foreground">
                      Not connected
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2 small leading-relaxed mt-5">
              <ShieldCheck
                size={17}
                className="shrink-0 text-success"
              />
              Your API keys are handled securely and are not
              displayed in the frontend after connection.
            </div>
          </section>

          <section className="panel section-gap">
            <span className="icon-box mb-4">
              <CircleHelp />
            </span>
            <h2>A little help goes a long way.</h2>
            <p className="sub text-sm">
              Find answers to your questions about Lexi Bridge.
            </p>
            <Button asChild variant="outline" className="mt-5">
              <Link to="/help">
                Help & Support <ArrowRight />
              </Link>
            </Button>
          </section>

          <Button
            variant="outline"
            className="mt-5"
            onClick={() => void signOut()}
          >
            <LogOut />
            Log out
          </Button>
        </div>
      </div>
    </Shell>
  );
}

export function Help() {
  return (
    <Shell title="Help & Support">
      <div className="page-heading">
        <div>
          <h1>How can we help?</h1>
          <p className="sub">
            A little clarity for your learning journey.
          </p>
        </div>
      </div>

      <section className="panel notes-body">
        <h2>Frequently asked questions</h2>

        {[
          {
            q: "Are my lectures being recorded?",
            a: "Your microphone audio is processed by Deepgram to create a live transcript. When you save a lecture, its transcript and related learning materials are stored in your account. Audio recordings are not saved as lecture files.",
          },
          {
            q: "Can I create a student account?",
            a: "Yes. Sign up with your full name, email, password and native language. Your profile is saved to your account and you can change your name and native language in Settings.",
          },
          {
            q: "Are the lecture notes generated by AI?",
            a: "Yes. Gemini helps identify academic terms, explain vocabulary, and generate lecture notes and learning materials.",
          },
          {
            q: "Which lecture languages are available?",
            a: "The lecture language selectors include English and Korean. Native language options include English, Korean, Mongolian (Монгол хэл), Russian, Chinese, Vietnamese, and Japanese. Lecture notes stay in the original lecture language.",
          },
          {
            q: "Can I practice vocabulary?",
            a: "Yes. You can use different practice modes, including flashcards, multiple choice, fill in the blanks, matching, true or false, translation practice, and more. Your practice progress is saved to your account.",
          },
          {
            q: "Do I need my own API keys?",
            a: "Yes. You need a Deepgram API key for live lecture transcription and a Gemini API key for AI-powered academic terms and lecture notes. You can find step-by-step instructions in Settings.",
          },
        ].map((f) => (
          <details
            className="border-b py-5"
            key={f.q}
          >
            <summary className="font-medium cursor-pointer">
              {f.q}
            </summary>
            <p className="mt-3">{f.a}</p>
          </details>
        ))}
      </section>

      <div className="two-columns section-gap">
        <section className="panel">
          <BookOpen className="text-primary mb-4" />
          <h2>Back to learning</h2>
          <Button asChild variant="link" className="mt-4">
            <Link to="/dashboard">
              Open your workspace <ArrowRight />
            </Link>
          </Button>
        </section>

        
<section className="panel">
  <Mail className="text-primary mb-4" />
  <h2>Contact support</h2>
  <p className="sub text-sm mt-2">
    Have a question or need help with Lexi Bridge?
    Feel free to contact me!
  </p>
  <a
    href="mailto:ulimayeva.liya@mail.ru"
    className="inline-flex items-center gap-2 mt-4 text-primary font-medium underline"
  >
    <Mail size={16} />
    ulimayeva.liya@mail.ru
  </a>
</section>

      </div>
    </Shell>
  );
}
