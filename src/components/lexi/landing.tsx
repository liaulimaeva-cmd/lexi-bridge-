import { Link } from "@tanstack/react-router";
import { ArrowRight, Mic, Languages, Sparkles, BookOpen, GraduationCap, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "./shell";
import { HeroLogo } from "./logo";
import { nativeLanguageOptions } from "@/lib/languages";
export function Landing() {
  return (
    <>
      <header className="landing-nav">
        <Brand />
        <nav className="landing-links">
          <Link to="/dashboard" className="extra">
            Student workspace
          </Link>
          <Link to="/help" className="extra">
            Help & Support
          </Link>
          <Button asChild variant="ghost">
            <Link to="/login">Login</Link>
          </Button>
          <Button asChild>
            <Link to="/signup">
              Sign Up <ArrowRight />
            </Link>
          </Button>
        </nav>
      </header>
      <main>
        <section className="landing-hero">
          <div className="landing-copy">
            <HeroLogo />
            <h1 className="landing-headline">
              Understand Every Lecture.
              <br />
              Master Every Word.
            </h1>
            <p>
              Your AI-powered academic companion for understanding lectures, mastering terminology,
              and learning with confidence.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/signup">
                  Get Started <ArrowRight />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={() =>
                  document.getElementById("features")?.scrollIntoView({
                    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ? "instant"
                      : "smooth",
                  })
                }
              >
                Explore Features
              </Button>
            </div>
            <div className="flex items-center gap-2 mt-7 text-xs">
              <Globe size={15} />
              Made for international university students
            </div>
          </div>
        </section>
        <section className="landing-section" id="features">
          <span className="eyebrow text-primary">MORE UNDERSTANDING. MORE CONFIDENCE.</span>
          <h2 className="mt-3">Make every lecture yours.</h2>
          <p className="sub">From the first word in class to the last question on your exam.</p>
          <div className="feature-grid">
            {[
              {
                icon: Mic,
                title: "Follow the conversation",
                text: "A dedicated space for English and Korean lecture transcripts, with academic terms in focus.",
              },
              {
                icon: Sparkles,
                title: "Find the important ideas",
                text: "Organized lecture notes and simpler summaries bring the big picture into view.",
              },
              {
                icon: Languages,
                title: "Grow your vocabulary",
                text: "Translations, clear definitions, and practice help new academic words become familiar.",
              },
            ].map((f) => (
              <article className="panel" key={f.title}>
                <span className="icon-box">
                  <f.icon size={24} />
                </span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="landing-section bg-secondary">
          <h2>A clearer path from listening to learning.</h2>
          <div className="feature-grid">
            {[
              {
                icon: BookOpen,
                title: "01 · Bring your lecture",
                text: "Choose your lecture language and the language you feel most comfortable with.",
              },
              {
                icon: GraduationCap,
                title: "02 · Review with clarity",
                text: "Return to lecture notes, important terms, and examples at your own pace.",
              },
              {
                icon: Languages,
                title: "03 · Make it stick",
                text: "Build confidence with flashcards and short vocabulary exercises.",
              },
            ].map((f) => (
              <div key={f.title}>
                <f.icon className="text-primary" size={24} />
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </div>
            ))}
          </div>
        </section>
        <section className="landing-section">
          <h2>Learning across languages.</h2>
          <p className="sub">
            English and Korean lectures. A learning experience that feels like home.
          </p>
          <div className="flex flex-wrap gap-3 mt-7">
            {nativeLanguageOptions.map((option) => (
              <span className="language-label" key={option.value}>
                {option.label}
              </span>
            ))}
          </div>
          <p className="small mt-5">
            Lecture language: English or Korean · Native language options shown in the sample
            workspace
          </p>
        </section>
      </main>
      <footer className="footer">
        <span>© 2026 Lexi Bridge</span>
        <span>Understand Every Lecture. Master Every Word.</span>
        <Link to="/help">Help & Support</Link>
      </footer>
    </>
  );
}
