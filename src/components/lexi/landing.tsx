import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  AudioLines,
  LibraryBig,
  GraduationCap,
  TrendingUp,
  Mic,
  Sparkles,
  BookA,
  Network,
  ClipboardList,
  Presentation,
  LifeBuoy,
  Layers,
  KeyRound,
  Lock,
  ShieldCheck,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "./shell";
import { nativeLanguageOptions } from "@/lib/languages";

const pillars = [
  {
    icon: AudioLines,
    title: "Understand Lectures",
    text: "Live transcripts in English and Korean, with clear notes and help for the parts you missed.",
  },
  {
    icon: LibraryBig,
    title: "Organize Knowledge",
    text: "Courses, a personal academic dictionary and concept maps keep everything you learn connected.",
  },
  {
    icon: GraduationCap,
    title: "Practice & Prepare",
    text: "Vocabulary practice and mock exams built from your own lectures and slides.",
  },
  {
    icon: TrendingUp,
    title: "Track Academic Progress",
    text: "See which topics are strong, which need work and which you have not tested yet.",
  },
];

const problems = [
  { title: "Lectures move too fast", text: "By the time one sentence is understood, the professor is three ideas ahead." },
  { title: "Academic language is its own language", text: "Field-specific terms and a professor's phrasing rarely appear in a dictionary." },
  { title: "Study materials are scattered", text: "Slides, notes, recordings and assignments live in different places and never connect." },
];

const features = [
  { icon: Mic, title: "Live Lecture", text: "Record, pause and resume with a running transcript." },
  { icon: Sparkles, title: "AI Notes", text: "Standard and Simple notes from each lecture." },
  { icon: LifeBuoy, title: "Lecture Recovery", text: "Explain any passage you did not follow." },
  { icon: BookA, title: "Academic Dictionary", text: "Every term you collect, searchable in one place." },
  { icon: Layers, title: "Vocabulary Practice", text: "Flashcards, matching, translation and more." },
  { icon: Network, title: "Concept Map", text: "See how the ideas in a course fit together." },
  { icon: Presentation, title: "Slide Connections", text: "Match each slide to what was said in class." },
  { icon: ClipboardList, title: "Assignment Decoder", text: "Turn instructions into clear requirements." },
  { icon: GraduationCap, title: "Mock Exams", text: "Timed or untimed, with charts and tables." },
];

const steps = [
  { title: "Capture", text: "Record a lecture or upload your course slides." },
  { title: "Understand", text: "Read notes, key terms and explanations in the language you think in." },
  { title: "Practise", text: "Review vocabulary and take mock exams built from your material." },
  { title: "Improve", text: "Follow your progress and focus on the topics that need it." },
];

export function Landing() {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Brand />
        <nav className="landing-links" aria-label="Main">
          <a href="#product" className="extra">Product</a>
          <a href="#how" className="extra">How it works</a>
          <a href="#privacy" className="extra">Privacy</a>
          <Button asChild variant="ghost">
            <Link to="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link to="/signup">Get started</Link>
          </Button>
        </nav>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-copy">
            <span className="landing-pill">AI-powered academic learning for international students</span>
            <h1 className="landing-headline">
              Understand lectures. Master concepts. Prepare for exams.{" "}
              <em>Study with confidence.</em>
            </h1>
            <p>
              Lexi Bridge supports your whole university journey — from the first word in class to the last
              question on your exam — in the language you are most comfortable with.
            </p>
            <div className="landing-cta">
              <Button asChild size="lg">
                <Link to="/signup">
                  Create your account <ArrowRight />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link to="/login">Log in</Link>
              </Button>
            </div>
          </div>

          <div className="preview-frame hero-preview" aria-label="Illustrative preview of the Lexi Bridge overview screen" role="img">
            <div className="preview-bar"><i /><i /><i /><span>Overview</span></div>
            <div className="preview-body">
              <div className="preview-next">
                <span className="eyebrow">Continue learning</span>
                <b>Review 6 terms you missed</b>
                <span className="preview-button">Review vocabulary</span>
              </div>
              <div className="preview-columns">
                <div className="preview-card">
                  <b>Learning insights</b>
                  <div className="gap-overview">
                    <span className="gap-strong" style={{ flexGrow: 5 }} />
                    <span className="gap-developing" style={{ flexGrow: 3 }} />
                    <span className="gap-weak" style={{ flexGrow: 2 }} />
                    <span className="gap-untested" style={{ flexGrow: 2 }} />
                  </div>
                  <span className="preview-line" /><span className="preview-line short" />
                </div>
                <div className="preview-card">
                  <b>My courses</b>
                  <span className="preview-line" /><span className="preview-line short" /><span className="preview-line" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section">
          <span className="eyebrow text-primary">The challenge</span>
          <h2>Studying in another language is twice the work.</h2>
          <p className="sub landing-lead">
            International students have to understand the subject and the language at the same time.
          </p>
          <div className="feature-grid">
            {problems.map((item, index) => (
              <article className="problem-card" key={item.title}>
                <span className="problem-number">0{index + 1}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section tinted" id="product">
          <span className="eyebrow text-primary">The solution</span>
          <h2>One place for the whole learning journey.</h2>
          <p className="sub landing-lead">
            Lexi Bridge turns what happens in class into notes, vocabulary, practice and progress you can act on.
          </p>
          <div className="pillar-grid">
            {pillars.map((pillar) => (
              <article className="panel pillar" key={pillar.title}>
                <span className="icon-box"><pillar.icon size={22} /></span>
                <h3>{pillar.title}</h3>
                <p>{pillar.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section">
          <span className="eyebrow text-primary">Inside Lexi Bridge</span>
          <h2>Tools that work together.</h2>
          <div className="tool-grid">
            {features.map((feature) => (
              <div className="tool" key={feature.title}>
                <feature.icon size={18} className="text-primary shrink-0" aria-hidden />
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-section tinted">
          <span className="eyebrow text-primary">A closer look</span>
          <h2>Designed for calm, focused study.</h2>
          <p className="sub landing-lead">Illustrative previews of the workspace.</p>
          <div className="preview-grid">
            <figure>
              <div className="preview-frame" role="img" aria-label="Illustrative preview of a live lecture transcript with highlighted academic terms">
                <div className="preview-bar"><i /><i /><i /><span>Lecture Studio</span></div>
                <div className="preview-body">
                  <span className="preview-chip">● Recording · 12:40</span>
                  <p className="preview-text">
                    …so the <mark>opportunity cost</mark> of a decision is the value of the next best alternative you give up…
                  </p>
                  <div className="preview-card">
                    <b>Opportunity cost</b>
                    <span className="preview-line" /><span className="preview-line short" />
                  </div>
                </div>
              </div>
              <figcaption>Follow the lecture as it happens, with key terms explained.</figcaption>
            </figure>
            <figure>
              <div className="preview-frame" role="img" aria-label="Illustrative preview of a mock exam question with a chart">
                <div className="preview-bar"><i /><i /><i /><span>Exam Preparation</span></div>
                <div className="preview-body">
                  <span className="preview-chip">Question 3 of 10 · 24:10 left</span>
                  <div className="preview-chart" aria-hidden>
                    <i style={{ height: "45%" }} /><i style={{ height: "70%" }} /><i style={{ height: "55%" }} /><i style={{ height: "90%" }} />
                  </div>
                  <span className="preview-option">A</span><span className="preview-option selected">B</span><span className="preview-option">C</span>
                </div>
              </div>
              <figcaption>Practise with exams built from your own lectures and slides.</figcaption>
            </figure>
            <figure>
              <div className="preview-frame" role="img" aria-label="Illustrative preview of learning progress by topic">
                <div className="preview-bar"><i /><i /><i /><span>Learning Progress</span></div>
                <div className="preview-body">
                  {[["gap-strong", "82%"], ["gap-developing", "64%"], ["gap-weak", "38%"]].map(([tone, width]) => (
                    <div className={`preview-progress ${tone}`} key={tone}>
                      <span className="preview-line short" />
                      <div className="progress-track"><div className="gap-fill" style={{ width }} /></div>
                    </div>
                  ))}
                </div>
              </div>
              <figcaption>Know exactly which topics to review next.</figcaption>
            </figure>
          </div>
        </section>

        <section className="landing-section" id="how">
          <span className="eyebrow text-primary">How it works</span>
          <h2>From listening to learning in four steps.</h2>
          <ol className="steps">
            {steps.map((step, index) => (
              <li key={step.title}>
                <span className="step-number">{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="language-row">
            <p className="small">Lectures in English or Korean. Explanations in:</p>
            {nativeLanguageOptions.map((option) => (
              <span className="language-label" key={option.value}>{option.label}</span>
            ))}
          </div>
        </section>

        <section className="landing-section tinted" id="privacy">
          <span className="eyebrow text-primary">Privacy and security</span>
          <h2>Your studies stay yours.</h2>
          <div className="feature-grid">
            {[
              { icon: Lock, title: "Private by default", text: "Your lectures, notes, vocabulary and results are visible only to your account." },
              { icon: KeyRound, title: "Your own AI keys, encrypted", text: "You connect your own Gemini and Deepgram keys. They are stored encrypted and never shown again." },
              { icon: ShieldCheck, title: "Transcripts, not recordings", text: "Lexi Bridge saves the lecture transcript. The audio itself is not stored." },
            ].map((item) => (
              <article className="panel pillar" key={item.title}>
                <span className="icon-box lilac"><item.icon size={20} /></span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-final">
          <h2>Study with confidence, in any lecture hall.</h2>
          <ul>
            {["Understand every lecture", "Keep your knowledge organised", "Walk into exams prepared"].map((item) => (
              <li key={item}><Check size={15} aria-hidden /> {item}</li>
            ))}
          </ul>
          <div className="landing-cta">
            <Button asChild size="lg">
              <Link to="/signup">
                Create your account <ArrowRight />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to="/login">Log in</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>© 2026 Lexi Bridge</span>
        <span>Understand lectures. Master concepts. Prepare for exams.</span>
        <Link to="/help">Help & Support</Link>
      </footer>
    </div>
  );
}
