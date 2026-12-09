// Browser-safe rules for the Overview screen. Everything here is computed from
// the student's own saved rows; nothing is invented when there is no data.
import { understandingStatus, type UnderstandingStatus } from "@/lib/academic-tools";

export type OverviewInput = {
  courses: { id: string; name: string; created_at: string }[];
  lectures: { id: string; title: string; course_id: string | null; created_at: string; duration: number | null; termCount: number }[];
  presentations: { id: string; course_id: string | null; lecture_id: string | null }[];
  progress: { lecture_id: string; attempts: number; correct_answers: number; needs_review: boolean; updated_at: string }[];
  practiceSessions: { id: string; lecture_id: string | null; course_id: string | null; total_questions: number; correct_answers: number; created_at: string }[];
  examSessions: { id: string; course_id: string | null; topic: string | null; lecture_ids: string[]; total_questions: number; correct_answers: number; created_at: string }[];
  assignments: { id: string; title: string; created_at: string }[];
  dictionaryCount: number;
};

export type ActivityKind = "lecture" | "practice" | "exam" | "assignment";
export type OverviewActivity = { id: string; kind: ActivityKind; title: string; detail: string; at: string; lectureId?: string };

export type OverviewCourse = {
  id: string;
  name: string;
  lectureCount: number;
  materialCount: number;
  /** Percentage of correct answers across this course's practice, or null when nothing has been answered. */
  accuracy: number | null;
  lastActivity: string | null;
};

export type OverviewTopic = { lectureId: string; title: string; status: UnderstandingStatus; accuracy: number | null };

export type Overview = {
  totals: { courses: number; lectures: number; terms: number; dictionary: number; recordedHours: number };
  courses: OverviewCourse[];
  topics: Record<UnderstandingStatus, number>;
  focusTopics: OverviewTopic[];
  strongTopics: OverviewTopic[];
  vocabulary: { practiced: number; total: number; needsReview: number; accuracy: number | null };
  exams: { taken: number; averageScore: number | null; lastScore: number | null };
  latestLecture: { id: string; title: string; at: string } | null;
  activity: OverviewActivity[];
};

export function percent(correct: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((Math.min(Math.max(correct, 0), total) / total) * 100);
}

const latest = (a: string | null, b: string) => (!a || b > a ? b : a);

export function buildOverview(input: OverviewInput): Overview {
  const lectureTitle = new Map(input.lectures.map((lecture) => [lecture.id, lecture.title]));

  // Evidence per lecture comes only from real answers: vocabulary practice and lecture practice.
  const evidence = new Map<string, { attempts: number; correct: number }>();
  const add = (lectureId: string, attempts: number, correct: number) => {
    if (!lectureTitle.has(lectureId) || attempts <= 0) return;
    const current = evidence.get(lectureId) ?? { attempts: 0, correct: 0 };
    current.attempts += attempts;
    current.correct += Math.min(correct, attempts);
    evidence.set(lectureId, current);
  };
  for (const item of input.progress) add(item.lecture_id, item.attempts, item.correct_answers);
  for (const session of input.practiceSessions) {
    if (session.lecture_id) add(session.lecture_id, session.total_questions, session.correct_answers);
  }
  // An exam built from exactly one lecture is evidence for that lecture.
  for (const exam of input.examSessions) {
    const [only, ...others] = exam.lecture_ids;
    if (only && others.length === 0) add(only, exam.total_questions, exam.correct_answers);
  }

  const topicList: OverviewTopic[] = input.lectures.map((lecture) => {
    const item = evidence.get(lecture.id);
    return {
      lectureId: lecture.id,
      title: lecture.title,
      status: understandingStatus(item?.attempts ?? 0, item?.correct ?? 0),
      accuracy: item ? percent(item.correct, item.attempts) : null,
    };
  });
  const topics: Record<UnderstandingStatus, number> = { strong: 0, developing: 0, weak: 0, untested: 0 };
  for (const topic of topicList) topics[topic.status] += 1;
  const byAccuracy = (a: OverviewTopic, b: OverviewTopic) => (a.accuracy ?? 0) - (b.accuracy ?? 0);

  const courses: OverviewCourse[] = input.courses.map((course) => {
    const lectures = input.lectures.filter((lecture) => lecture.course_id === course.id);
    const lectureIds = new Set(lectures.map((lecture) => lecture.id));
    let attempts = 0;
    let correct = 0;
    let lastActivity: string | null = null;
    for (const lecture of lectures) {
      const item = evidence.get(lecture.id);
      if (item) {
        attempts += item.attempts;
        correct += item.correct;
      }
      lastActivity = latest(lastActivity, lecture.created_at);
    }
    for (const session of input.practiceSessions) {
      const belongs = session.course_id === course.id || (session.lecture_id !== null && lectureIds.has(session.lecture_id));
      if (belongs) lastActivity = latest(lastActivity, session.created_at);
    }
    for (const exam of input.examSessions) {
      if (exam.course_id === course.id) lastActivity = latest(lastActivity, exam.created_at);
    }
    const materialCount = input.presentations.filter(
      (item) => item.course_id === course.id || (item.lecture_id !== null && lectureIds.has(item.lecture_id)),
    ).length;
    return { id: course.id, name: course.name, lectureCount: lectures.length, materialCount, accuracy: percent(correct, attempts), lastActivity };
  });
  courses.sort((a, b) => (b.lastActivity ?? "").localeCompare(a.lastActivity ?? ""));

  const vocabAttempts = input.progress.reduce((sum, item) => sum + item.attempts, 0);
  const vocabCorrect = input.progress.reduce((sum, item) => sum + Math.min(item.correct_answers, item.attempts), 0);
  const totalTerms = input.lectures.reduce((sum, lecture) => sum + lecture.termCount, 0);

  const examScores = [...input.examSessions]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((exam) => percent(exam.correct_answers, exam.total_questions))
    .filter((score): score is number => score !== null);

  const activity: OverviewActivity[] = [
    ...input.lectures.map((lecture) => ({
      id: `lecture-${lecture.id}`, kind: "lecture" as const, title: lecture.title, detail: "Lecture saved", at: lecture.created_at, lectureId: lecture.id,
    })),
    ...input.practiceSessions.map((session) => ({
      id: `practice-${session.id}`,
      kind: "practice" as const,
      title: (session.lecture_id && lectureTitle.get(session.lecture_id)) || "Lecture practice",
      detail: `Practice: ${session.correct_answers}/${session.total_questions} correct`,
      at: session.created_at,
    })),
    ...input.examSessions.map((exam) => ({
      id: `exam-${exam.id}`,
      kind: "exam" as const,
      title: exam.topic?.trim() || "Mock exam",
      detail: `Mock exam: ${exam.correct_answers}/${exam.total_questions} correct`,
      at: exam.created_at,
    })),
    ...input.assignments.map((assignment) => ({
      id: `assignment-${assignment.id}`, kind: "assignment" as const, title: assignment.title, detail: "Assignment decoded", at: assignment.created_at,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  const newest = [...input.lectures].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

  return {
    totals: {
      courses: input.courses.length,
      lectures: input.lectures.length,
      terms: totalTerms,
      dictionary: input.dictionaryCount,
      recordedHours: Math.round((input.lectures.reduce((sum, lecture) => sum + (lecture.duration ?? 0), 0) / 3600) * 10) / 10,
    },
    courses,
    topics,
    focusTopics: topicList.filter((topic) => topic.status === "weak" || topic.status === "developing").sort(byAccuracy).slice(0, 3),
    strongTopics: topicList.filter((topic) => topic.status === "strong").sort(byAccuracy).reverse().slice(0, 3),
    vocabulary: {
      practiced: input.progress.filter((item) => item.attempts > 0).length,
      total: totalTerms,
      needsReview: input.progress.filter((item) => item.needs_review).length,
      accuracy: percent(vocabCorrect, vocabAttempts),
    },
    exams: {
      taken: input.examSessions.length,
      averageScore: examScores.length ? Math.round(examScores.reduce((sum, score) => sum + score, 0) / examScores.length) : null,
      lastScore: examScores[0] ?? null,
    },
    latestLecture: newest ? { id: newest.id, title: newest.title, at: newest.created_at } : null,
    activity,
  };
}

export type NextStep = { title: string; text: string; to: "/live-lecture" | "/practice" | "/understanding" | "/exam-preparation" | "/lectures"; action: string };

/** One clear suggestion for what to do next, chosen from real data only. */
export function nextStep(overview: Overview): NextStep {
  if (overview.totals.lectures === 0) {
    return { title: "Record your first lecture", text: "Lexi Bridge builds your notes, vocabulary and practice from the lectures you save.", to: "/live-lecture", action: "Start a lecture" };
  }
  if (overview.vocabulary.needsReview > 0) {
    const count = overview.vocabulary.needsReview;
    return { title: `Review ${count} ${count === 1 ? "term" : "terms"} you missed`, text: "A short review now makes these words easier to remember in your next lecture.", to: "/practice", action: "Review vocabulary" };
  }
  const focus = overview.focusTopics[0];
  if (focus) {
    return { title: `Strengthen "${focus.title}"`, text: "Your answers show this topic needs the most attention.", to: "/understanding", action: "See what to review" };
  }
  if (overview.topics.untested > 0) {
    return { title: "Test what you have learned", text: `${overview.topics.untested} of your lectures ${overview.topics.untested === 1 ? "has" : "have"} not been practised yet.`, to: "/exam-preparation", action: "Create a mock exam" };
  }
  return { title: "Keep your momentum", text: "Your tested topics are in good shape. Add a new lecture or challenge yourself with a harder exam.", to: "/exam-preparation", action: "Create a mock exam" };
}
