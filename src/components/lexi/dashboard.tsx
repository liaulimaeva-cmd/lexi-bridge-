import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Mic,
  ArrowRight,
  BookOpen,
  Languages,
  Clock,
  GraduationCap,
  ClipboardList,
  BookA,
  Layers,
  FolderOpen,
  PencilLine,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { EmptyState, ErrorState, LoadingState } from "./states";
import { useProfile } from "@/hooks/use-student";
import { firstName } from "@/lib/auth-helpers";
import { getOverview } from "@/lib/overview.functions";
import { nextStep, type ActivityKind, type Overview } from "@/lib/overview";

const activityIcons: Record<ActivityKind, LucideIcon> = {
  lecture: BookOpen,
  practice: PencilLine,
  exam: GraduationCap,
  assignment: ClipboardList,
};

const quickActions = [
  { to: "/live-lecture", label: "Start Live Lecture", icon: Mic },
  { to: "/exam-preparation", label: "Create Mock Exam", icon: GraduationCap },
  { to: "/assignments", label: "Decode Assignment", icon: ClipboardList },
  { to: "/practice", label: "Review Vocabulary", icon: Layers },
  { to: "/dictionary", label: "Academic Dictionary", icon: BookA },
] as const;

const topicLabels = [
  { key: "strong", label: "Strong" },
  { key: "developing", label: "Developing" },
  { key: "weak", label: "Needs work" },
  { key: "untested", label: "Not yet tested" },
] as const;

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function greeting(hour: number) {
  if (hour < 5) return "Studying late";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function Dashboard() {
  const { profile } = useProfile();
  const name = firstName(profile?.full_name);
  const loadOverview = useServerFn(getOverview);
  const query = useQuery({ queryKey: ["overview"], queryFn: () => loadOverview() });

  return (
    <Shell title="Overview">
      <div className="page-heading">
        <div>
          <h1>
            {greeting(new Date().getHours())}
            {name ? `, ${name}` : ""}
          </h1>
          <p className="sub">Here is where your studies stand and what to do next.</p>
        </div>
        <Button asChild size="lg">
          <Link to="/live-lecture">
            <Mic />
            Start Live Lecture
          </Link>
        </Button>
      </div>

      {query.isPending ? (
        <div className="panel">
          <LoadingState label="Loading your overview…" rows={4} />
        </div>
      ) : query.isError ? (
        <ErrorState
          message={query.error instanceof Error && query.error.message ? query.error.message : "Could not load your overview. Please try again."}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      ) : (
        <OverviewBody overview={query.data} />
      )}
    </Shell>
  );
}

function OverviewBody({ overview }: { overview: Overview }) {
  const step = nextStep(overview);
  const testedTopics = overview.topics.strong + overview.topics.developing + overview.topics.weak;
  const totalTopics = testedTopics + overview.topics.untested;

  const stats = [
    { icon: FolderOpen, label: "Courses", value: String(overview.totals.courses), tone: "" },
    { icon: BookOpen, label: "Saved lectures", value: String(overview.totals.lectures), tone: "lilac" },
    { icon: Languages, label: "Academic terms", value: String(overview.totals.terms), tone: "pink" },
    { icon: Clock, label: "Recorded", value: `${overview.totals.recordedHours} h`, tone: "green" },
  ];

  return (
    <>
      <section className="next-step" aria-label="Continue learning">
        <div className="min-w-0">
          <span className="eyebrow">Continue learning</span>
          <h2>{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <div className="next-step-actions">
          <Button asChild size="lg">
            <Link to={step.to}>
              {step.action} <ArrowRight />
            </Link>
          </Button>
          {overview.latestLecture && (
            <Button asChild variant="outline" size="lg">
              <Link to="/lectures/$lectureId" params={{ lectureId: overview.latestLecture.id }}>
                Open latest lecture
              </Link>
            </Button>
          )}
        </div>
      </section>

      <div className="stats">
        {stats.map((stat) => (
          <div className="panel stat" key={stat.label}>
            <span className={`icon-box ${stat.tone}`}>
              <stat.icon size={20} />
            </span>
            <div>
              <p className="stat-value">{stat.value}</p>
              <p className="small">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="dashboard-grid">
        <div className="stack">
          <section className="panel">
            <div className="panel-title">
              <h2>My courses</h2>
              <Link to="/courses" className="link-more">
                All courses <ArrowRight size={14} />
              </Link>
            </div>
            {overview.courses.length === 0 ? (
              <EmptyState icon={FolderOpen} title="No courses yet" text="Create a course to keep its lectures and materials together.">
                <Button asChild variant="outline">
                  <Link to="/courses">Create a course</Link>
                </Button>
              </EmptyState>
            ) : (
              <div className="overview-courses">
                {overview.courses.slice(0, 4).map((course) => (
                  <Link key={course.id} to="/courses/$courseId" params={{ courseId: course.id }} className="overview-course">
                    <h3 className="truncate">{course.name}</h3>
                    <p className="small">
                      {course.lectureCount} {course.lectureCount === 1 ? "lecture" : "lectures"} · {course.materialCount}{" "}
                      {course.materialCount === 1 ? "material" : "materials"}
                    </p>
                    <div className="progress-track" aria-hidden>
                      <div className="progress-fill" style={{ width: `${course.accuracy ?? 0}%` }} />
                    </div>
                    <p className="small">
                      {course.accuracy === null ? "Not practised yet" : `${course.accuracy}% correct in practice`}
                      {course.lastActivity ? ` · active ${formatDate(course.lastActivity)}` : ""}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-title">
              <h2>Recent activity</h2>
            </div>
            {overview.activity.length === 0 ? (
              <EmptyState icon={Clock} title="Nothing here yet" text="Your saved lectures, practice sessions, exams and decoded assignments will appear here." />
            ) : (
              <ul className="activity-list">
                {overview.activity.map((item) => {
                  const Icon = activityIcons[item.kind];
                  const body = (
                    <>
                      <span className="icon-box small-box">
                        <Icon size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="activity-title truncate">{item.title}</span>
                        <span className="small">{item.detail}</span>
                      </span>
                      <span className="small shrink-0">{formatDate(item.at)}</span>
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {item.lectureId ? (
                        <Link to="/lectures/$lectureId" params={{ lectureId: item.lectureId }} className="activity-row">{body}</Link>
                      ) : (
                        <Link
                          to={item.kind === "exam" ? "/exam-preparation" : item.kind === "assignment" ? "/assignments" : "/lecture-content-practice"}
                          className="activity-row"
                        >
                          {body}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-title">
              <h2>Learning insights</h2>
              <Link to="/understanding" className="link-more">
                Details <ArrowRight size={14} />
              </Link>
            </div>

            {totalTopics === 0 ? (
              <EmptyState icon={TrendingUp} title="No insights yet" text="Insights appear once you save a lecture and answer practice or exam questions." />
            ) : (
              <>
                <div className="gap-overview" role="img" aria-label={`${overview.topics.strong} strong, ${overview.topics.developing} developing, ${overview.topics.weak} needing work and ${overview.topics.untested} untested topics`}>
                  {topicLabels.map((item) =>
                    overview.topics[item.key] > 0 ? (
                      <span key={item.key} className={`gap-${item.key}`} style={{ flexGrow: overview.topics[item.key] }} />
                    ) : null,
                  )}
                </div>
                <div className="insight-legend">
                  {topicLabels.map((item) => (
                    <span key={item.key} className={`gap-${item.key}`}>
                      <i className="gap-dot" /> {item.label} <b>{overview.topics[item.key]}</b>
                    </span>
                  ))}
                </div>

                {overview.focusTopics.length > 0 && (
                  <div className="insight-block">
                    <p className="insight-label">Needs improvement</p>
                    {overview.focusTopics.map((topic) => (
                      <Link key={topic.lectureId} to="/lectures/$lectureId" params={{ lectureId: topic.lectureId }} className="insight-row">
                        <span className="truncate">{topic.title}</span>
                        <span className="small shrink-0">{topic.accuracy}%</span>
                      </Link>
                    ))}
                  </div>
                )}
                {overview.strongTopics.length > 0 && (
                  <div className="insight-block">
                    <p className="insight-label">Strong topics</p>
                    {overview.strongTopics.map((topic) => (
                      <Link key={topic.lectureId} to="/lectures/$lectureId" params={{ lectureId: topic.lectureId }} className="insight-row">
                        <span className="truncate">{topic.title}</span>
                        <span className="small shrink-0">{topic.accuracy}%</span>
                      </Link>
                    ))}
                  </div>
                )}

                <dl className="insight-facts">
                  <div>
                    <dt>Vocabulary practised</dt>
                    <dd>
                      {overview.vocabulary.practiced} of {overview.vocabulary.total}
                      {overview.vocabulary.accuracy !== null ? ` · ${overview.vocabulary.accuracy}% correct` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt>Mock exams</dt>
                    <dd>
                      {overview.exams.taken === 0
                        ? "None taken yet"
                        : `${overview.exams.taken} taken · average ${overview.exams.averageScore}% · latest ${overview.exams.lastScore}%`}
                    </dd>
                  </div>
                  <div>
                    <dt>Dictionary entries</dt>
                    <dd>{overview.totals.dictionary}</dd>
                  </div>
                </dl>
              </>
            )}
          </section>

          <section className="panel">
            <div className="panel-title">
              <h2>Quick actions</h2>
            </div>
            <div className="quick-actions">
              {quickActions.map((action) => (
                <Link key={action.to} to={action.to} className="quick-action">
                  <action.icon size={17} aria-hidden />
                  <span>{action.label}</span>
                  <ArrowRight size={14} className="ml-auto" aria-hidden />
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
