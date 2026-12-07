
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Mic,
  ArrowRight,
  BookOpen,
  Languages,
  Clock,
  GraduationCap,
  Brain,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { LogoSymbol } from "./logo";
import { useProfile } from "@/hooks/use-student";
import { firstName } from "@/lib/auth-helpers";
import { getMyLectures } from "@/lib/lectures.functions";

type DashboardTerm = {
  term: string;
  translation?: string;
  definition?: string;
  context?: string;
};

export function Dashboard() {
  const { profile, isLoading: isProfileLoading } = useProfile();
  const name = firstName(profile?.full_name);

  const [myLectures, setMyLectures] = useState<
    Awaited<ReturnType<typeof getMyLectures>>
  >([]);
  const [isLoadingLectures, setIsLoadingLectures] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const loadLectures = async () => {
      try {
        setIsLoadingLectures(true);
        setLoadError("");

        const result = await getMyLectures();
        setMyLectures(result);
      } catch (error) {
        console.error("Dashboard lectures error:", error);
        setLoadError("Could not load your lectures. Please try again.");
      } finally {
        setIsLoadingLectures(false);
      }
    };

    void loadLectures();
  }, []);

  const allTerms: DashboardTerm[] = myLectures.flatMap((lecture) => {
    if (!Array.isArray(lecture.academic_terms)) {
      return [];
    }

    return lecture.academic_terms as unknown as DashboardTerm[];
  });

  const totalLectures = myLectures.length;
  const totalTerms = allTerms.length;

  const totalSeconds = myLectures.reduce(
    (total, lecture) => total + (Number(lecture.duration) || 0),
    0,
  );

  const totalHours = (totalSeconds / 3600).toFixed(1);

  const featuredTerm = allTerms[0];

  const recentLectures = myLectures.slice(0, 3);

  const stats = [
    {
      icon: BookOpen,
      label: "Lectures saved",
      value: isLoadingLectures || loadError ? "—" : String(totalLectures),
      hint: "Your saved lectures",
      color: "",
    },
    {
      icon: Languages,
      label: "Words collected",
      value: isLoadingLectures || loadError ? "—" : String(totalTerms),
      hint: "Academic Terms",
      color: "lilac",
    },
    {
      icon: Clock,
      label: "Learning time",
      value: isLoadingLectures || loadError ? "—" : `${totalHours} hrs`,
      hint: "Total recorded time",
      color: "green",
    },
  ];

  return (
    <Shell title="Dashboard">
      <div className="page-heading">
        <div>
          <h1>
            {isProfileLoading
              ? "Welcome back"
              : name
                ? `Welcome back, ${name}`
                : "Welcome back"}
          </h1>
          <p className="sub">
            Every lecture is a new opportunity. Let’s make it count.
          </p>
        </div>

        <Button asChild size="lg">
          <Link to="/live-lecture">
            <Mic />
            Start New Lecture
          </Link>
        </Button>
      </div>

      <section className="study-hero">
        <div>
          <span className="eyebrow">YOUR LEARNING JOURNEY</span>
          <h2>
            Less language barriers.
            <br />
            More lightbulb moments.
          </h2>
          <p>
            Turn your lectures into knowledge that stays with you, in a
            language that feels like home.
          </p>
          <Button asChild variant="secondary" className="mt-5">
            <Link to="/live-lecture">
              Let’s learn something new <ArrowRight />
            </Link>
          </Button>
        </div>

        <LogoSymbol className="dashboard-logo" />
      </section>

      <div className="stats">
        {stats.map((stat) => (
          <div className="panel stat" key={stat.label}>
            <span className={`icon-box ${stat.color}`}>
              <stat.icon size={21} />
            </span>
            <div>
              <p className="small">{stat.label}</p>
              <p className="stat-value">{stat.value}</p>
              <p className="small">{stat.hint}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="dashboard-grid">
        <div>
          <section className="panel">
            <div className="panel-title">
              <h2>Recent lectures</h2>
              <Link
                to="/lectures"
                className="text-primary text-xs flex items-center gap-1"
              >
                View all <ArrowRight size={14} />
              </Link>
            </div>

            {isLoadingLectures ? (
              <p className="sub text-sm mt-5">Loading your lectures...</p>
            ) : loadError ? (
              <p className="text-sm text-destructive mt-5">{loadError}</p>
            ) : recentLectures.length === 0 ? (
              <div className="text-center py-8">
                <BookOpen
                  size={30}
                  className="mx-auto text-muted-foreground mb-3"
                />
                <h3>No lectures yet</h3>
                <p className="sub text-sm mt-2">
                  Your saved lectures will appear here.
                </p>
                <Button asChild variant="outline" className="mt-5">
                  <Link to="/live-lecture">
                    <Mic />
                    Record your first lecture
                  </Link>
                </Button>
              </div>
            ) : (
              recentLectures.map((lecture, index) => (
                <div className="lecture-row" key={lecture.id}>
                  <span
                    className={`icon-box ${
                      index === 1 ? "lilac" : index === 2 ? "green" : ""
                    }`}
                  >
                    <BookOpen size={21} />
                  </span>

                  <div className="lecture-info">
                    <h3>{lecture.title}</h3>
                    <p className="small mb-3">Saved lecture</p>

                    <div className="meta">
                      <span
                        className={`badge ${
                          lecture.lecture_language === "Korean"
                            ? "korean"
                            : ""
                        }`}
                      >
                        {lecture.lecture_language}
                      </span>

                      <span className="small">
                        {new Date(lecture.created_at).toLocaleDateString()}
                      </span>

                      <span className="small flex items-center gap-1">
                        <Clock size={11} />
                        {Math.floor(lecture.duration / 60)}:
                        {String(lecture.duration % 60).padStart(2, "0")}
                      </span>
                    </div>
                  </div>

                  <Button asChild variant="ghost" size="icon">
                    <Link
                      to="/lectures/$lectureId"
                      params={{ lectureId: lecture.id }}
                      aria-label={`Open ${lecture.title}`}
                    >
                      <ArrowUpRight />
                    </Link>
                  </Button>
                </div>
              ))
            )}
          </section>

          <div className="panel section-gap">
            <div className="panel-title">
              <h2>A little practice goes a long way</h2>
              <Brain className="text-lilac-foreground" size={20} />
            </div>

            <p className="sub text-sm">
              {totalTerms > 0
                ? `You have collected ${totalTerms} academic ${
                    totalTerms === 1 ? "term" : "terms"
                  } from your lectures.`
                : "Your Academic Terms will appear here after you save your first lecture."}
              <br />
              Give them a moment to stick.
            </p>

            <Button asChild variant="outline" className="mt-5">
              <Link to="/practice">
                Practice your vocabulary <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>

        <div>
          <section className="panel">
            <div className="panel-title">
              <h2>Your learning overview</h2>
              <GraduationCap size={20} className="text-primary" />
            </div>

            <p className="small">Your progress so far.</p>

            <div className="progress-row">
              <div>
                <span>Saved lectures</span>
                <span className="text-muted-foreground">
                  {isLoadingLectures ? "—" : totalLectures}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill words"
                  style={{
                    width: `${Math.min(totalLectures * 10, 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="progress-row">
              <div>
                <span>Academic Terms</span>
                <span className="text-muted-foreground">
                  {isLoadingLectures ? "—" : totalTerms}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill time"
                  style={{
                    width: `${Math.min(totalTerms * 2, 100)}%`,
                  }}
                />
              </div>
            </div>

            <div className="border-t pt-4 flex gap-2 items-center text-success text-xs">
              <GraduationCap size={15} />
              Every saved lecture is a step forward.
            </div>
          </section>

          <section className="panel word-feature">
            <div className="flex justify-between">
              <span className="eyebrow text-lilac-foreground">
                FROM YOUR LECTURES
              </span>
              <Sparkles size={17} className="text-lilac-foreground" />
            </div>

            {isLoadingLectures ? (
              <p className="sub text-sm mt-4">Loading your vocabulary...</p>
            ) : featuredTerm ? (
              <>
                <h3>{featuredTerm.term}</h3>
                <span className="small">Academic term</span>

                {featuredTerm.definition && (
                  <p>{featuredTerm.definition}</p>
                )}

                {featuredTerm.translation && (
                  <p className="text-lilac-foreground text-sm">
                    {featuredTerm.translation}
                  </p>
                )}
              </>
            ) : (
              <>
                <h3>Your next word</h3>
                <p>
                  Save a lecture to discover your first academic term here.
                </p>
              </>
            )}

            <Link
              to="/vocabulary"
              className="text-lilac-foreground flex gap-1 items-center text-xs font-semibold mt-4"
            >
              Explore your vocabulary <ArrowRight size={14} />
            </Link>
          </section>
        </div>
      </div>

      <div className="quick-links">
        {[
          {
            to: "/notes",
            icon: Sparkles,
            title: "Your notes, made clearer",
            text: "Revisit the key ideas from class.",
          },
          {
            to: "/vocabulary",
            icon: Languages,
            title: "Build your academic voice",
            text: "One new word at a time.",
          },
          {
            to: "/practice",
            icon: Brain,
            title: "Make knowledge stick",
            text: "A quick practice, a lasting impact.",
          },
        ].map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="panel quick-link"
          >
            <span className="icon-box">
              <item.icon size={19} />
            </span>
            <div className="flex-1">
              <h3 className="text-xs">{item.title}</h3>
              <p>{item.text}</p>
            </div>
            <ArrowUpRight size={16} className="text-muted-foreground" />
          </Link>
        ))}
      </div>
    </Shell>
  );
}
