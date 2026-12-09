
import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState } from "./states";
import { aiFailureKindFromMessage } from "@/lib/ai-errors";
import { useEffect, useState } from "react";
import {
  BookOpen,
  Sparkles,
  Check,
  X,
  RefreshCw,
  History,
  Clock,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import {
  getMyCourses,
  getMyLectures,
  getMyPresentations,
} from "@/lib/lectures.functions";
import { generateLecturePractice } from "@/lib/gemini.functions";
import {
  getLecturePracticeSessions,
  saveLecturePracticeSession,
} from "@/lib/practice.functions";
import { CustomLearningInputs } from "./custom-learning-inputs";
import { EducationalVisual } from "./educational-visual";
import type { ExampleImage, EducationalVisual as Visual } from "@/lib/learning-tools";
import type { Json } from "@/integrations/supabase/types";

type Course = Awaited<ReturnType<typeof getMyCourses>>[number];
type Lecture = Awaited<ReturnType<typeof getMyLectures>>[number];
type Presentation = Awaited<
  ReturnType<typeof getMyPresentations>
>[number];
type Session = Awaited<ReturnType<typeof getLecturePracticeSessions>>[number];

type PracticeType =
  | "multiple_choice"
  | "true_false"
  | "short_answer"
  | "explain_concept"
  | "application";

type Question = {
  visual?: Visual;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
};

const practiceTypes: {
  value: PracticeType;
  label: string;
  description: string;
}[] = [
  {
    value: "multiple_choice",
    label: "Multiple Choice",
    description: "Choose the correct answer",
  },
  {
    value: "true_false",
    label: "True or False",
    description: "Evaluate statements",
  },
  {
    value: "short_answer",
    label: "Short Answer",
    description: "Answer in your own words",
  },
  {
    value: "explain_concept",
    label: "Explain Concept",
    description: "Explain important lecture concepts",
  },
  {
    value: "application",
    label: "Application",
    description: "Apply knowledge to real situations",
  },
];

function getPracticeLabel(type: string) {
  return (
    practiceTypes.find((item) => item.value === type)?.label ??
    type.replaceAll("_", " ")
  );
}

function formatSessionDate(date: string) {
  return new Date(date).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LectureContentPractice() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);

  const [courseId, setCourseId] = useState("all");
  const [lectureId, setLectureId] = useState("all");

  const [sourceType, setSourceType] = useState<"lecture" | "presentation">(
  "lecture",
);
const [presentationId, setPresentationId] = useState("all");

const [practiceLanguage, setPracticeLanguage] = useState("source");

  const [practiceType, setPracticeType] =
    useState<PracticeType>("multiple_choice");

  const [difficulty, setDifficulty] = useState<
    "easy" | "medium" | "hard"
  >("medium");

  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [exampleImages, setExampleImages] = useState<ExampleImage[]>([]);
  const [includeVisuals, setIncludeVisuals] = useState(false);
  const [questionCount, setQuestionCount] = useState(5);
  const [reviewSession, setReviewSession] = useState<Session | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<
    { answer: string; isCorrect: boolean }[]
  >([]);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [revealed, setRevealed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");

  async function refreshHistory() {
    try {
      const data = await getLecturePracticeSessions();
      setSessions(data);
    } catch (err) {
      console.error("Failed to load practice history:", err);
    }
  }

  useEffect(() => {
    async function loadData() {
      try {
        const [
  coursesData,
  lecturesData,
  presentationsData,
  sessionsData,
] = await Promise.all([
  getMyCourses(),
  getMyLectures(),
  getMyPresentations(),
  getLecturePracticeSessions(),
]);

        setCourses(coursesData);
        setLectures(lecturesData);
        setPresentations(presentationsData);
        setSessions(sessionsData);
      } catch (err) {
        console.error("Failed to load practice data:", err);
        setError("Could not load your courses, lectures or practice history.");
      } finally {
        setLoading(false);
        setHistoryLoading(false);
      }
    }

    void loadData();
  }, []);

  const availableLectures =
    courseId === "all"
      ? lectures
      : lectures.filter((lecture) => lecture.course_id === courseId);

const availablePresentations =
  courseId === "all"
    ? presentations
    : presentations.filter(
        (presentation) => presentation.course_id === courseId,
      );

  const selectedLectures =
    lectureId === "all"
      ? availableLectures
      : availableLectures.filter((lecture) => lecture.id === lectureId);

const selectedPresentations =
  presentationId === "all"
    ? availablePresentations
    : availablePresentations.filter(
        (presentation) => presentation.id === presentationId,
      );

  const currentQuestion = questions[currentIndex];

  const correctCount = answers.filter(
    (item) => item.isCorrect,
  ).length;

  function resetSession() {
    setQuestions([]);
    setAnswers([]);
    setCurrentIndex(0);
    setDraft("");
    setRevealed(false);
    setSaved(false);
    setError("");
  }

  async function startPractice() {
  const selectedMaterials =
    sourceType === "lecture"
      ? selectedLectures
      : selectedPresentations;

  if (selectedMaterials.length === 0 && !additionalInstructions.trim() && exampleImages.length === 0) {
    setError(
      sourceType === "lecture"
        ? "There are no lectures available for this selection."
        : "There are no presentations available for this selection.",
    );
    return;
  }

  if (selectedMaterials.length > 10) {
    setError(
      "Please select a maximum of 10 materials for one practice session.",
    );
    return;
  }

  try {
    setGenerating(true);
    setError("");
    resetSession();

    const result = await continueAfterPause(() => generateLecturePractice({
      data: {
        ...(sourceType === "lecture"
          ? {
              ...(lectureId !== "all"
                ? { lectureIds: [lectureId] }
                : {
                    lectureIds: selectedLectures.map(
                      (lecture) => lecture.id,
                    ),
                  }),
            }
          : {
              presentationIds: selectedPresentations.map(
                (presentation) => presentation.id,
              ),
            }),
        practiceType,
        questionCount,
        additionalInstructions,
        exampleImages,
        includeVisuals,
        difficulty,
        practiceLanguage,
      },
    }), { label: "Your practice" });

    setQuestions(result.questions as Question[]);
  } catch (err) {
    console.error("Generate practice error:", err);
    setError(
      err instanceof Error
        ? err.message
        : "Could not generate your practice questions.",
    );
  } finally {
    setGenerating(false);
  }
}

  function revealAnswer() {
    if (!draft.trim()) {
      setError("Please enter or select an answer first.");
      return;
    }

    setError("");
    setRevealed(true);
  }


async function saveCompletedSession(
  completedAnswers: { answer: string; isCorrect: boolean }[],
) {
  if (saving || saved || questions.length === 0) return;

  try {
    setSaving(true);
    setError("");

    const selectedLecture =
      sourceType === "lecture" && lectureId !== "all"
        ? lectures.find((lecture) => lecture.id === lectureId)
        : undefined;

    const selectedPresentation =
      sourceType === "presentation" && presentationId !== "all"
        ? presentations.find(
            (presentation) => presentation.id === presentationId,
          )
        : undefined;

    const resultCourseId =
      selectedLecture?.course_id ??
      selectedPresentation?.course_id ??
      (courseId !== "all" ? courseId : null);

    await saveLecturePracticeSession({
      data: {
        courseId: resultCourseId,
        lectureId: selectedLecture?.id ?? null,
        presentationId: selectedPresentation?.id ?? null,
        practiceType,
        questions: questions as unknown as Json[],
        answers: completedAnswers as unknown as Json[],
        totalQuestions: questions.length,
        correctAnswers: completedAnswers.filter(
          (item) => item.isCorrect,
        ).length,
      },
    });

    setSaved(true);
    await refreshHistory();
  } catch (err) {
    console.error("Save practice session error:", err);
    setError(
      "Your answers are safe, but the results could not be saved. Please try again.",
    );
  } finally {
    setSaving(false);
  }
}

  async function gradeAnswer(isCorrect: boolean) {
    if (!currentQuestion || saving || answers.length >= questions.length) {
      return;
    }

    const updatedAnswers = [
      ...answers,
      { answer: draft.trim(), isCorrect },
    ];

    setAnswers(updatedAnswers);
    setRevealed(false);
    setDraft("");
    setError("");

    if (updatedAnswers.length < questions.length) {
      setCurrentIndex((index) => index + 1);
      return;
    }

    await saveCompletedSession(updatedAnswers);
  }

  const accuracy =
    questions.length > 0
      ? Math.round((correctCount / questions.length) * 100)
      : 0;

  return (
    <Shell title="Lecture Content Practice">
      {loading ? (
        <div className="panel text-center">
          Loading your courses and practice history...
        </div>
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>Learn beyond memorization.</h1>
              <p className="sub">
                Practice concepts, ideas and applications from your lectures.
              </p>
            </div>
            <span className="badge">
              <Sparkles size={13} className="mr-1" />
              AI Practice
            </span>
          </div>

          {questions.length === 0 ? (
            <div className="panel">
              <div className="flex items-center gap-3 mb-5">
                <BookOpen size={22} />
                <div>
                  <h2 className="font-semibold">
                    Create a practice session
                  </h2>
                  <p className="sub text-sm">
                    Gemini will create questions using your saved lecture content.
                  </p>
                </div>
              </div>

              <div className="field mb-4">
                <label htmlFor="practice-course">Course</label>
                <select
                  id="practice-course"
                  value={courseId}
                  onChange={(event) => {
                    setCourseId(event.target.value);
                    setLectureId("all");
                    resetSession();
                  }}
                >
                  <option value="all">All Courses</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </select>
              </div>

              
<div className="field mb-4">
  <label htmlFor="practice-source">Practice source</label>
  <select
    id="practice-source"
    value={sourceType}
    onChange={(event) => {
      setSourceType(event.target.value as "lecture" | "presentation");
      setLectureId("all");
      setPresentationId("all");
      resetSession();
    }}
  >
    <option value="lecture">Recorded lectures</option>
    <option value="presentation">Saved presentations</option>
  </select>
</div>
<div className="field mb-4">
  <label htmlFor="practice-language">Practice language</label>
  <select
    id="practice-language"
    value={practiceLanguage}
    onChange={(event) => {
      setPracticeLanguage(event.target.value);
      resetSession();
    }}
  >
    <option value="source">Same as source material</option>
    <option value="English">English</option>
    <option value="Korean">Korean</option>
    <option value="Russian">Russian</option>
    <option value="Chinese">Chinese</option>
    <option value="Vietnamese">Vietnamese</option>
    <option value="Japanese">Japanese</option>
    <option value="Mongolian">Mongolian</option>
  </select>
</div>
{sourceType === "lecture" ? (
  <div className="field mb-4">
    <label htmlFor="practice-lecture">Lecture</label>
    <select
      id="practice-lecture"
      value={lectureId}
      onChange={(event) => {
        setLectureId(event.target.value);
        resetSession();
      }}
    >
      <option value="all">All Lectures</option>
      {availableLectures.map((lecture) => (
        <option key={lecture.id} value={lecture.id}>
          {lecture.title}
        </option>
      ))}
    </select>
  </div>
) : (
  <div className="field mb-4">
    <label htmlFor="practice-presentation">Presentation</label>
    <select
      id="practice-presentation"
      value={presentationId}
      onChange={(event) => {
        setPresentationId(event.target.value);
        resetSession();
      }}
    >
      <option value="all">All Presentations</option>
      {availablePresentations.map((presentation) => (
        <option key={presentation.id} value={presentation.id}>
          {presentation.file_name}
        </option>
      ))}
    </select>
  </div>
)}


              <div className="field mb-4">
                <label htmlFor="practice-type">Exercise type</label>
                <select
                  id="practice-type"
                  value={practiceType}
                  onChange={(event) =>
                    setPracticeType(event.target.value as PracticeType)
                  }
                >
                  {practiceTypes.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field mb-5"><label htmlFor="practice-count">Number of questions</label><select id="practice-count" value={questionCount} onChange={(e) => setQuestionCount(Number(e.target.value))}>{[3,5,10].map((count) => <option key={count} value={count}>{count}</option>)}</select></div>
              <div className="field mb-5"><label htmlFor="practice-instructions">Custom Practice Requirements</label><textarea id="practice-instructions" value={additionalInstructions} onChange={(e) => setAdditionalInstructions(e.target.value)} maxLength={4000} rows={4} placeholder="Topic, learning objectives, lecturer requirements or example question style…" /></div>
              <CustomLearningInputs images={exampleImages} onImagesChange={setExampleImages} includeVisuals={includeVisuals} onVisualsChange={setIncludeVisuals} disabled={generating} />
              <div className="field mb-5">
                <label htmlFor="practice-difficulty">Difficulty</label>
                <select
                  id="practice-difficulty"
                  value={difficulty}
                  onChange={(event) =>
                    setDifficulty(
                      event.target.value as "easy" | "medium" | "hard",
                    )
                  }
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              
<p className="small mb-4">
  {sourceType === "lecture"
    ? `${selectedLectures.length} lecture${selectedLectures.length === 1 ? "" : "s"} selected`
    : `${selectedPresentations.length} presentation${selectedPresentations.length === 1 ? "" : "s"} selected`}
</p>


              <AiProgress active={generating} label="Creating practice questions from your material" />
              {!generating && (
                <ErrorState
                  message={error}
                  onRetry={aiFailureKindFromMessage(error) ? () => void startPractice() : undefined}
                />
              )}

<Button
  className="w-full mt-4"
  onClick={() => void startPractice()}
  disabled={
    generating ||
    (!additionalInstructions.trim() && exampleImages.length === 0 && (sourceType === "lecture"
      ? selectedLectures.length === 0
      : selectedPresentations.length === 0))
  }
>
  <Sparkles size={16} />
  {generating ? "Generating questions..." : "Generate Practice"}
</Button>

            </div>
          ) : answers.length === questions.length ? (
            <div className="panel text-center">
              {saved ? (
                <>
                  <div className="flex justify-center mb-4">
                    <Trophy size={42} className="text-primary" />
                  </div>

                  <h2 className="text-2xl font-semibold mb-2">
                    Practice completed!
                  </h2>

                  <p className="sub mb-6">
                    Your results have been saved successfully.
                  </p>

                  <div className="rounded-xl bg-muted p-5 mb-6">
                    <p className="text-4xl font-bold mb-2">{accuracy}%</p>
                    <p className="font-medium">
                      {correctCount} of {questions.length} correct answers
                    </p>
                  </div>

                  <Button
                    className="w-full"
                    onClick={resetSession}
                  >
                    <RefreshCw size={16} />
                    Create another practice
                  </Button>
                </>
              ) : (
                <>
                  <div className="flex justify-center mb-4">
                    <Clock size={40} className="text-primary" />
                  </div>

                  <h2 className="text-xl font-semibold mb-2">
                    Your practice is complete!
                  </h2>

                  <p className="sub mb-5">
                    Your answers are safe, but we couldn't save your results.
                    Please try again.
                  </p>

                  <div className="rounded-xl bg-muted p-5 mb-5">
                    <p className="text-3xl font-bold mb-2">{accuracy}%</p>
                    <p className="font-medium">
                      {correctCount} of {questions.length} correct answers
                    </p>
                  </div>

                  {error && (
                    <p className="text-sm text-destructive mb-4" role="alert">
                      {error}
                    </p>
                  )}

                  <Button
                    className="w-full"
                    onClick={() => void saveCompletedSession(answers)}
                    disabled={saving}
                  >
                    <RefreshCw size={16} />
                    {saving ? "Saving results..." : "Retry saving results"}
                  </Button>

                  <p className="small mt-3">
                    You won't need to answer the questions again.
                  </p>
                </>
              )}
            </div>
          ) : currentQuestion ? (
            <div className="panel practice-card">
              <div className="flex justify-between items-center mb-5">
                <span className="eyebrow text-primary">
                  QUESTION {currentIndex + 1} OF {questions.length}
                </span>
                <span className="small">
                  {getPracticeLabel(practiceType)}
                </span>
              </div>

              <div className="h-2 rounded-full bg-muted overflow-hidden mb-7">
                <div
                  className="h-full bg-primary rounded-full"
                  style={{
                    width: `${((currentIndex + 1) / questions.length) * 100}%`,
                  }}
                />
              </div>

              <h2 className="text-xl font-semibold mb-6">
                {currentQuestion.question}
              </h2>

              <EducationalVisual visual={currentQuestion.visual} />
              {practiceType === "multiple_choice" ||
              practiceType === "true_false" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0">
  {(practiceType === "true_false"
    ? ["True", "False"]
    : currentQuestion.options
  ).map((option) => (
    <Button
      key={option}
      className="w-full min-w-0 h-auto min-h-12 whitespace-normal break-words text-left justify-start px-4 py-3"
      variant={draft === option ? "secondary" : "outline"}
      disabled={revealed}
      onClick={() => setDraft(option)}
    >
      {option}
    </Button>
  ))}
</div>
              ) : (
                <div className="field">
                  <textarea
                    aria-label="Your answer"
                    placeholder="Write your answer here..."
                    rows={4}
                    value={draft}
                    disabled={revealed}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                </div>
              )}

              {revealed && (
                <div className="border-t pt-5 mt-5">
                  <p className="font-semibold mb-2">Suggested answer</p>
                  <p>{currentQuestion.correctAnswer}</p>

                  {currentQuestion.explanation && (
                    <p className="sub text-sm mt-3">
                      {currentQuestion.explanation}
                    </p>
                  )}

                  <p className="small mt-4">
                    Did your answer demonstrate the same understanding?
                  </p>

                  <div className="flex gap-3 mt-3">
                    <Button
                      className="flex-1"
                      onClick={() => void gradeAnswer(true)}
                      disabled={saving}
                    >
                      <Check size={16} />
                      I got it
                    </Button>

                    <Button
                      className="flex-1"
                      variant="outline"
                      onClick={() => void gradeAnswer(false)}
                      disabled={saving}
                    >
                      <X size={16} />
                      Need practice
                    </Button>
                  </div>
                </div>
              )}

              {!revealed && (
                <Button
                  className="w-full mt-6"
                  onClick={revealAnswer}
                  disabled={!draft.trim()}
                >
                  Check answer
                </Button>
              )}

              {error && (
                <p className="text-sm text-destructive mt-4" role="alert">
                  {error}
                </p>
              )}

              <p className="small mt-5 text-center">
                {answers.length} of {questions.length} answered
              </p>
            </div>
          ) : null}

          {reviewSession && <section className="mt-6 space-y-5"><div className="flex justify-between items-center gap-3"><h2>Practice Review</h2><Button variant="outline" size="sm" onClick={() => setReviewSession(null)}>Close review</Button></div>{(Array.isArray(reviewSession.questions) ? reviewSession.questions as unknown as Question[] : []).map((question, index) => <article className="border-b pb-5" key={index}><h3>{index + 1}. {question.question}</h3><EducationalVisual visual={question.visual} /><p className="mt-3"><strong>Suggested answer:</strong> {question.correctAnswer}</p><p className="sub">{question.explanation}</p></article>)}</section>}
          <div className="panel mt-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <History size={21} />
                <div>
                  <h2 className="font-semibold">Practice History</h2>
                  <p className="sub text-sm">
                    Your previous practice sessions.
                  </p>
                </div>
              </div>
              <span className="badge">{sessions.length} sessions</span>
            </div>

            {historyLoading ? (
              <p className="sub text-sm">Loading history...</p>
            ) : sessions.length === 0 ? (
              <div className="text-center py-6">
                <Clock size={28} className="mx-auto mb-3 opacity-60" />
                <p className="font-medium">No practice sessions yet</p>
                <p className="sub text-sm mt-1">
                  Your completed AI practices will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => {
                  const course = courses.find(
                    (item) => item.id === session.course_id,
                  );
                  const lecture = lectures.find(
                    (item) => item.id === session.lecture_id,
                  );
                  const presentation = presentations.find(
  (item) => item.id === session.presentation_id,
);

                  const sessionAccuracy =
                    session.total_questions > 0
                      ? Math.round(
                          (session.correct_answers /
                            session.total_questions) *
                            100,
                        )
                      : 0;

                  return (
                    <div
                      key={session.id}
                      className="rounded-xl border p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold">
                            {getPracticeLabel(session.practice_type)}
                          </h3>
                          <p className="sub text-sm mt-1">
                            {course?.name ??
                              (session.course_id ? "Course" : "All courses")}
                            {" · "}
                            
{lecture?.title ??
  presentation?.file_name ??
  (session.lecture_id
    ? "Lecture"
    : session.presentation_id
      ? "Presentation"
      : "Multiple materials")}

                          </p>
                          <p className="small mt-2">
                            {formatSessionDate(session.created_at)}
                          </p>
                          <Button className="mt-3" variant="outline" size="sm" onClick={() => setReviewSession(session)}>Review session</Button>
                        </div>

                        <div className="text-right">
                          <div className="flex items-center justify-end gap-1 font-semibold">
                            <Trophy size={15} />
                            {sessionAccuracy}%
                          </div>
                          <p className="small mt-1">
                            {session.correct_answers}/
                            {session.total_questions} correct
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
