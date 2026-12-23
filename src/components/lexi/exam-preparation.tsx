
import { continueAfterPause } from "@/lib/ai-pause";
import { ErrorState, SaveStatus } from "./states";
import { ConfirmDialog, LeaveGuard } from "./leave-guard";
import { useAutosave } from "@/hooks/use-autosave";
import { alignExamDraft, clearDraft, examDraftKey, examDraftSchema, isWorkId, newWorkId, readDraft, retrySave, storableContinuation, type ExamDraft } from "@/lib/work-drafts";
import { aiFailureKindFromMessage } from "@/lib/ai-errors";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  ArrowLeft,
  BookOpen,
  Sparkles,
  Check,
  X,
  RefreshCw,
  History,
  Clock,
  Trophy,
  GraduationCap,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { Shell } from "./shell";
import {
  getMyCourses,
  getMyLectures,
  getMyPresentations,
  uploadPresentation,
} from "@/lib/lectures.functions";
import { generateMockExam } from "@/lib/gemini.functions";
import { analyzeExamMaterialBatch, prepareExamMaterials } from "@/lib/exam-materials.functions";
import { completeExamVisuals, retryWhenLimited, runMaterialPipeline, type PipelineProgress } from "@/lib/exam-pipeline";
import { ExamBuildProgress } from "./exam-build-progress";
import {
  getExamSessions,
  saveExamSession,
  updateExamSessionReview,
} from "@/lib/practice.functions";
import { CustomLearningInputs } from "./custom-learning-inputs";
import { EducationalVisual } from "./educational-visual";
import { QuestionVisual } from "./question-visual";
import { AskLexiButton, useLexiPage } from "./ask-lexi";
import { addVisualQuestions, appendMissingVisualQuestions, appendNewQuestions, replaceQuestionVisual } from "@/lib/exam-questions";
import { examDeadline, remainingExamSeconds, examExpired, type ExampleImage, type EducationalVisual as Visual } from "@/lib/learning-tools";
import type { Json } from "@/integrations/supabase/types";
import { groupPresentationsByCourse } from "@/lib/academic-tools";

type Course = Awaited<ReturnType<typeof getMyCourses>>[number];
type Lecture = Awaited<ReturnType<typeof getMyLectures>>[number];
type Presentation = Awaited<
  ReturnType<typeof getMyPresentations>
>[number];

type Session = Awaited<ReturnType<typeof getExamSessions>>[number] & {
  current_correct_answers?: number | null;
};

type Difficulty = "easy" | "medium" | "hard";

type ExamLanguage =
  | "auto"
  | "English"
  | "Korean"
  | "Russian"
  | "Chinese"
  | "Japanese"
  | "Mongolian"
  | "Vietnamese";

type QuestionType =
  | "multiple_choice"
  | "fill_blank"
  | "complete_sentence"
  | "correct_mistake"
  | "matching"
  | "translation"
  | "short_answer";

type MatchingPair = {
  left: string;
  right: string;
};

type Question = {
  visual?: Visual;
  type: QuestionType;
  question: string;
  options?: string[];
  correctAnswer: string;
  acceptedAnswers?: string[];
  pairs?: MatchingPair[];
  matchingOptions?: string[];
  explanation: string;
  sourceRefs?: string[];
};

type SavedAnswer = {
  answer: string;
  systemCorrect: boolean;
  studentOverride: boolean;
  isCorrect: boolean;
  originalCorrect: boolean;
  mistakeCorrected: boolean;
};

const questionTypeOptions: {
  value: QuestionType;
  label: string;
  description: string;
}[] = [
  {
    value: "multiple_choice",
    label: "Multiple Choice",
    description: "Choose the correct answer.",
  },
  {
    value: "fill_blank",
    label: "Fill in the Blanks",
    description: "Complete missing words.",
  },
  {
    value: "complete_sentence",
    label: "Complete the Sentence",
    description: "Finish a sentence using the correct expression.",
  },
  {
    value: "correct_mistake",
    label: "Correct the Mistake",
    description: "Find and fix a language mistake.",
  },
  {
    value: "matching",
    label: "Matching",
    description: "Match terms with their meanings.",
  },
  {
    value: "translation",
    label: "Translation Practice",
    description: "Translate words or expressions.",
  },
  {
    value: "short_answer",
    label: "Short Answer",
    description: "Explain a concept in your own words.",
  },
];

const languageOptions: {
  value: ExamLanguage;
  label: string;
}[] = [
  { value: "auto", label: "Auto-detect from study materials" },
  { value: "English", label: "English" },
  { value: "Korean", label: "한국어 (Korean)" },
  { value: "Russian", label: "Русский (Russian)" },
  { value: "Chinese", label: "中文 (Chinese)" },
  { value: "Japanese", label: "日本語 (Japanese)" },
  { value: "Mongolian", label: "Монгол (Mongolian)" },
  { value: "Vietnamese", label: "Tiếng Việt (Vietnamese)" },
];

const questionTypeLabels: Record<QuestionType, string> = {
  multiple_choice: "Multiple Choice",
  fill_blank: "Fill in the Blanks",
  complete_sentence: "Complete the Sentence",
  correct_mistake: "Correct the Mistake",
  matching: "Matching",
  translation: "Translation Practice",
  short_answer: "Short Answer",
};

function formatSessionDate(date: string) {
  return new Date(date).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizeAnswer(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!?。！？]+$/g, "");
}

function parseMatchingAnswer(value: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(value);

    if (
      parsed !== null &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, string>;
    }
  } catch {
    // An incomplete matching answer is not correct.
  }

  return {};
}

function isQuestionCorrect(question: Question, answer: string) {
  if (!answer.trim()) return false;

  if (question.type === "matching") {
    const userPairs = parseMatchingAnswer(answer);
    const expectedPairs = question.pairs ?? [];

    if (expectedPairs.length === 0) {
      try {
        const parsed = JSON.parse(question.correctAnswer) as Record<
          string,
          string
        >;

        return Object.entries(parsed).every(
          ([left, right]) =>
            normalizeAnswer(userPairs[left] ?? "") ===
            normalizeAnswer(String(right)),
        );
      } catch {
        return false;
      }
    }

    return (
      Object.keys(userPairs).length === expectedPairs.length &&
      expectedPairs.every(
        (pair) =>
          normalizeAnswer(userPairs[pair.left] ?? "") ===
          normalizeAnswer(pair.right),
      )
    );
  }

  const acceptedAnswers = [
    question.correctAnswer,
    ...(question.acceptedAnswers ?? []),
  ];

  return acceptedAnswers.some(
    (correctAnswer) =>
      normalizeAnswer(answer) === normalizeAnswer(correctAnswer),
  );
}

function formatMatchingAnswer(value: string) {
  const pairs = parseMatchingAnswer(value);
  const entries = Object.entries(pairs);

  if (entries.length === 0) return value || "No answer";

  return entries.map(([left, right]) => `${left} → ${right}`).join("\n");
}

function getQuestionAnswerLabel(question: Question, answer: string) {
  return question.type === "matching"
    ? formatMatchingAnswer(answer)
    : answer || "No answer";
}

const LEXI_EXAM_GUARD = "The student is taking this exam right now and has not submitted it. Do not reveal or confirm the correct answer to any exam question, and do not say which option is right or wrong. You may explain the underlying concept, clarify what the question is asking, define terms, and give hints.";

function shortNotice(have: number, requested: number, reason: string | null): string {
  const missing = requested - have;
  return `This exam has ${have} of the ${requested} questions you asked for. ${reason ? `${reason} ` : "Gemini did not write enough usable questions this time. "}The ${have} finished question${have === 1 ? " is" : "s are"} kept — choose "Continue generating" to add the remaining ${missing}.`;
}

export function ExamPreparation() {
  const presentationFileInputRef = useRef<HTMLInputElement>(null);

  const [isUploadingPresentation, setIsUploadingPresentation] =
    useState(false);
  const [presentationUploadError, setPresentationUploadError] = useState("");
  const [presentationUploadMessage, setPresentationUploadMessage] =
    useState("");

  const [courses, setCourses] = useState<Course[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);

  const [selectedLectureIds, setSelectedLectureIds] = useState<string[]>([]);
  const [selectedPresentationIds, setSelectedPresentationIds] = useState<
    string[]
  >([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);

  const [topic, setTopic] = useState("");
  const [questionCount, setQuestionCount] = useState(10);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [examLanguage, setExamLanguage] = useState<ExamLanguage>("auto");

  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<
    QuestionType[]
  >([
    "multiple_choice",
    "fill_blank",
    "complete_sentence",
    "correct_mistake",
    "matching",
    "translation",
    "short_answer",
  ]);

  const [additionalInstructions, setAdditionalInstructions] = useState("");
  const [exampleImages, setExampleImages] = useState<ExampleImage[]>([]);
  const [includeVisuals, setIncludeVisuals] = useState(false);
  const [visualNotice, setVisualNotice] = useState("");
  const [visualContinuation, setVisualContinuation] = useState<{
    request: Parameters<typeof generateMockExam>[0]["data"];
    retry: NonNullable<Awaited<ReturnType<typeof generateMockExam>>["visualRetry"]>;
  } | null>(null);
  const [continuingVisuals, setContinuingVisuals] = useState(false);
  const visualRun = useRef(0);
  // Set when Gemini could not reach the chosen number of questions; the finished ones are kept.
  const [questionContinuation, setQuestionContinuation] = useState<{
    request: Parameters<typeof generateMockExam>[0]["data"];
    retry: NonNullable<Awaited<ReturnType<typeof generateMockExam>>["questionRetry"]>;
    requested: number;
  } | null>(null);
  const [questionNotice, setQuestionNotice] = useState("");
  const [continuingQuestions, setContinuingQuestions] = useState(false);
  const questionRun = useRef(0);
  const [sourceNotices, setSourceNotices] = useState<string[]>([]);
  const [coverageNote, setCoverageNote] = useState("");
  const [buildProgress, setBuildProgress] = useState<PipelineProgress | null>(null);
  const [openPresentationCourse, setOpenPresentationCourse] = useState<
    string | null
  >(null);
  const [timedMode, setTimedMode] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [timeExpired, setTimeExpired] = useState(false);
  const expiryHandled = useRef(false);
  const expireExam = useRef<() => void>(() => undefined);

  const [questions, setQuestions] = useState<Question[]>([]);
  const [examLectureIds, setExamLectureIds] = useState<string[]>([]);
  const [examPresentationIds, setExamPresentationIds] = useState<string[]>(
    [],
  );
  const [examCourseId, setExamCourseId] = useState<string | null>(null);
  const [examTopic, setExamTopic] = useState("");
  const [examDifficulty, setExamDifficulty] =
    useState<Difficulty>("medium");
  const [examLanguageUsed, setExamLanguageUsed] = useState("");

  const [answers, setAnswers] = useState<string[]>([]);
  const [studentOverrides, setStudentOverrides] = useState<boolean[]>([]);
  const [examSessionId, setExamSessionId] = useState<string | null>(null);
  const [savedExamAnswers, setSavedExamAnswers] = useState<SavedAnswer[]>([]);
  const [reviewDraftAnswers, setReviewDraftAnswers] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [showReview, setShowReview] = useState(false);

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");

  // Unfinished work is kept on this device: see src/lib/work-drafts.ts.
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [draftId, setDraftId] = useState("");
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [expiredAway, setExpiredAway] = useState(false);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const savingRef = useRef(false);
  const scrollToQuestion = useRef<number | null>(null);

  function restoreDraft(stored: ExamDraft) {
    const draft = alignExamDraft(stored);
    // Restoring never submits: an exam whose time ran out while away waits for the student.
    const away = !draft.submitted && examExpired(draft.deadline, Date.now());
    expiryHandled.current = away || draft.submitted;
    setExpiredAway(away);
    setQuestions(draft.questions as unknown as Question[]);
    setAnswers(draft.answers);
    setStudentOverrides(draft.overrides);
    setDeadline(draft.deadline);
    setRemainingSeconds(remainingExamSeconds(draft.deadline, Date.now()));
    setExamLectureIds(draft.config.lectureIds);
    setExamPresentationIds(draft.config.presentationIds);
    setExamCourseId(draft.config.courseId);
    setExamTopic(draft.config.topic);
    setExamDifficulty(draft.config.difficulty);
    setExamLanguageUsed(draft.config.language);
    setVisualNotice(draft.notes.visual);
    setQuestionNotice(draft.notes.question);
    setCoverageNote(draft.notes.coverage);
    setSourceNotices(draft.notes.sources);
    setQuestionContinuation((draft.questionContinuation ?? null) as typeof questionContinuation);
    setVisualContinuation((draft.visualContinuation ?? null) as typeof visualContinuation);
    setDraftId(draft.id);
    setCurrentQuestion(draft.currentQuestion);
    setSubmitted(draft.submitted);
    setTimeExpired(draft.timeExpired);
    setRestoredAt(draft.savedAt);
    if (!draft.submitted) scrollToQuestion.current = draft.currentQuestion;
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let userId: string | null = null;
      try {
        const { data } = await supabase.auth.getSession();
        userId = data.session?.user.id ?? null;
      } catch {
        userId = null;
      }
      if (cancelled || !userId) return;
      const key = examDraftKey(userId);
      const stored = readDraft(key, examDraftSchema);
      if (stored) restoreDraft(stored);
      setDraftKey(key);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An exam counts as unfinished work until its results are in the history.
  const examDraft = useMemo<ExamDraft | null>(() => {
    if (questions.length === 0 || saved || examSessionId) return null;
    return {
      version: 1,
      id: draftId,
      savedAt: Date.now(),
      questions: questions as unknown as ExamDraft["questions"],
      answers,
      overrides: studentOverrides,
      currentQuestion,
      deadline,
      submitted,
      timeExpired,
      config: { lectureIds: examLectureIds, presentationIds: examPresentationIds, courseId: examCourseId, topic: examTopic, difficulty: examDifficulty, language: examLanguageUsed },
      notes: { visual: visualNotice, question: questionNotice, coverage: coverageNote, sources: sourceNotices },
      questionContinuation: storableContinuation(questionContinuation),
      visualContinuation: storableContinuation(visualContinuation),
    };
  }, [questions, answers, studentOverrides, currentQuestion, deadline, submitted, timeExpired, saved, examSessionId, draftId, examLectureIds, examPresentationIds, examCourseId, examTopic, examDifficulty, examLanguageUsed, visualNotice, questionNotice, coverageNote, sourceNotices, questionContinuation, visualContinuation]);
  const autosave = useAutosave(draftKey, examDraft);
  const unfinished = examDraft !== null;

  useEffect(() => {
    if (scrollToQuestion.current === null || questions.length === 0) return;
    const target = scrollToQuestion.current;
    scrollToQuestion.current = null;
    document.getElementById(`exam-question-${target}`)?.scrollIntoView?.({ block: "center" });
  }, [questions.length, restoredAt]);

  function abandonExam() {
    setConfirmAbandon(false);
    if (draftKey) clearDraft(draftKey);
    resetExam();
  }

  async function refreshHistory() {
    try {
      const data = await getExamSessions();
      setSessions(data);
    } catch (err) {
      console.error("Failed to load exam history:", err);
    }
  }

  function openExamSession(session: Session) {
    if (unfinished) return;
    const savedQuestions = session.questions as unknown as Question[];

    const storedAnswers = session.answers as unknown as {
      answer?: string;
      systemCorrect?: boolean;
      studentOverride?: boolean;
      isCorrect?: boolean;
      originalCorrect?: boolean;
      mistakeCorrected?: boolean;
    }[];

    const restoredAnswers: SavedAnswer[] = savedQuestions.map(
      (question, index) => {
        const stored = storedAnswers?.[index];
        const answer = stored?.answer ?? "";

        const systemCorrect =
          typeof stored?.systemCorrect === "boolean"
            ? stored.systemCorrect
            : isQuestionCorrect(question, answer);

        const studentOverride = stored?.studentOverride === true;

        const originalCorrect =
          typeof stored?.originalCorrect === "boolean"
            ? stored.originalCorrect
            : systemCorrect || studentOverride;

        return {
          answer,
          systemCorrect,
          studentOverride,
          isCorrect:
            typeof stored?.isCorrect === "boolean"
              ? stored.isCorrect
              : systemCorrect || studentOverride,
          originalCorrect,
          mistakeCorrected: stored?.mistakeCorrected === true,
        };
      },
    );

    setQuestions(savedQuestions);
    setAnswers(restoredAnswers.map((item) => item.answer));
    setStudentOverrides(
      restoredAnswers.map((item) => item.studentOverride),
    );
    setSavedExamAnswers(restoredAnswers);
    setReviewDraftAnswers(restoredAnswers.map((item) => item.answer));

    setExamSessionId(session.id);
    setExamCourseId(session.course_id);
    setExamLectureIds(session.lecture_ids ?? []);
    setExamPresentationIds(session.presentation_ids ?? []);
    setExamTopic(session.topic ?? "");
    setExamDifficulty(session.difficulty as Difficulty);

    setSubmitted(true);
    setShowReview(true);
    setSaved(true);
    setError("");
  }

  async function submitReviewCorrections() {
    if (!examSessionId || saving) return;

    const updatedAnswers = savedExamAnswers.map((item, index) => {
      const question = questions[index];
      const draft = reviewDraftAnswers[index] ?? item.answer;

      if (!question) return item;

      const isActiveMistake =
        !item.originalCorrect &&
        !item.studentOverride &&
        !item.mistakeCorrected;

      const corrected =
        isActiveMistake && isQuestionCorrect(question, draft);

      return {
        ...item,
        answer: corrected ? draft : item.answer,
        systemCorrect: corrected || item.systemCorrect,
        isCorrect: item.isCorrect || corrected,
        mistakeCorrected: item.mistakeCorrected || corrected,
      };
    });

    const correctedCount = updatedAnswers.filter(
      (item) => item.isCorrect || item.mistakeCorrected,
    ).length;

    try {
      setSaving(true);
      setError("");

      await updateExamSessionReview({
        data: {
          sessionId: examSessionId,
          answers: updatedAnswers as unknown as Json[],
          correctAnswers: correctedCount,
        },
      });

      setSavedExamAnswers(updatedAnswers);
      setAnswers(updatedAnswers.map((item) => item.answer));
      setStudentOverrides(updatedAnswers.map((item) => item.studentOverride));
      setReviewDraftAnswers(updatedAnswers.map((item) => item.answer));

      await refreshHistory();
    } catch (err) {
      console.error("Failed to save corrections:", err);
      setError("Could not save your corrections. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    async function loadData() {
      try {
        const [
          courseData,
          lectureData,
          presentationData,
          sessionData,
        ] = await Promise.all([
          getMyCourses(),
          getMyLectures(),
          getMyPresentations(),
          getExamSessions(),
        ]);

        setCourses(courseData);
        setLectures(lectureData);
        setPresentations(presentationData);
        setSessions(sessionData);
      } catch (err) {
        console.error("Failed to load exam preparation data:", err);
        setError("Could not load your courses, lectures or exam history.");
      } finally {
        setLoading(false);
        setHistoryLoading(false);
      }
    }

    void loadData();
  }, []);

  const availableLectures = lectures;
  const availablePresentations = presentations;

  const groupedPresentations = groupPresentationsByCourse(
    presentations,
    lectures,
  );
  const presentationGroups = [...groupedPresentations.entries()]
    .map(([key, items]) => ({
      key,
      name:
        key === "uncategorized"
          ? "Not assigned to a course"
          : (courses.find((course) => course.id === key)?.name ??
            "Course"),
      items,
    }))
    .sort((first, second) =>
      first.key === "uncategorized"
        ? 1
        : second.key === "uncategorized"
          ? -1
          : first.name.localeCompare(second.name),
    );
  const openPresentationGroup =
    presentationGroups.find(
      (group) => group.key === openPresentationCourse,
    ) ?? null;

  const selectedLectures = lectures.filter((lecture) =>
    selectedLectureIds.includes(lecture.id),
  );

  const selectedPresentations = presentations.filter((presentation) =>
    selectedPresentationIds.includes(presentation.id),
  );

  const correctCount = questions.filter((question, index) => {
    const systemCorrect = isQuestionCorrect(
      question,
      answers[index] ?? "",
    );

    return systemCorrect || studentOverrides[index] === true;
  }).length;

  const accuracy =
    questions.length > 0
      ? Math.round((correctCount / questions.length) * 100)
      : 0;

  const mistakes = questions
    .map((question, index) => ({
      question,
      answer: answers[index] ?? "",
      index,
    }))
    .filter(
      (item) =>
        !isQuestionCorrect(item.question, item.answer) &&
        studentOverrides[item.index] !== true,
    );

  // While the exam is open Lexi may explain and hint, but never hand out answers.
  useLexiPage(questions.length === 0 ? null : {
    kind: "exam",
    section: "Mock Test",
    ...(examTopic ? { topic: examTopic } : {}),
    ...(submitted ? {} : { guard: LEXI_EXAM_GUARD }),
  });

  const answeredCount = answers.filter((answer) => answer?.trim()).length;

  function resetExam() {
    visualRun.current += 1;
    questionRun.current += 1;
    setQuestionContinuation(null);
    setQuestionNotice("");
    setDeadline(null); setRemainingSeconds(null); setTimeExpired(false); expiryHandled.current = false;
    setExpiredAway(false); setRestoredAt(null); setCurrentQuestion(0); setDraftId("");
    setVisualNotice("");
    setVisualContinuation(null);
    setSourceNotices([]);
    setCoverageNote("");
    setQuestions([]);
    setExamLectureIds([]);
    setExamPresentationIds([]);
    setExamCourseId(null);
    setExamTopic("");
    setAnswers([]);
    setStudentOverrides([]);
    setExamSessionId(null);
    setSavedExamAnswers([]);
    setReviewDraftAnswers([]);
    setSubmitted(false);
    setShowReview(false);
    setSaved(false);
    setExamLanguageUsed("");
    setError("");
  }

  function toggleQuestionType(type: QuestionType) {
    setSelectedQuestionTypes((current) =>
      current.includes(type)
        ? current.filter((item) => item !== type)
        : [...current, type],
    );
    resetExam();
  }

  const handlePresentationUpload = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setPresentationUploadError("");
    setPresentationUploadMessage("");

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (!extension || !["pdf", "ppt", "pptx"].includes(extension)) {
      setPresentationUploadError(
        "Please upload a PDF, PPT, or PPTX file.",
      );
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setPresentationUploadError(
        "File size must not exceed 20 MB.",
      );
      return;
    }

    setIsUploadingPresentation(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        throw new Error("Please sign in again.");
      }

      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const newPath = () => `${authData.user.id}/${crypto.randomUUID()}-${safeFileName}`;

      const mimeTypes: Record<string, string> = {
        pdf: "application/pdf",
        ppt: "application/vnd.ms-powerpoint",
        pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      };

      const mimeType =
        file.type || mimeTypes[extension] || "application/octet-stream";

      // Upload once; a temporary Gemini limit repeats only processing of this stored object.
const storagePath = newPath();
const { error: uploadError } = await supabase.storage
        .from("lecture-presentations")
        .upload(storagePath, file, {
          upsert: false,
          contentType: mimeType,
        });

      if (uploadError) throw uploadError;

      await continueAfterPause(async () => {
      await uploadPresentation({
        data: {
          storagePath,
          fileName: file.name,
          mimeType,
          fileSize: file.size,
          ...(openPresentationCourse &&
          openPresentationCourse !== "uncategorized"
            ? { courseId: openPresentationCourse }
            : {}),
        },
      });
}, { label: `Reading ${file.name}` });

      const updatedPresentations = await getMyPresentations();
      setPresentations(updatedPresentations);

      setPresentationUploadMessage(
        "Presentation uploaded successfully.",
      );
    } catch (uploadError) {
      setPresentationUploadError(
        uploadError instanceof Error
          ? uploadError.message
          : "Upload failed. Please try again.",
      );
    } finally {
      setIsUploadingPresentation(false);
    }
  };

  async function startExam() {
    const cleanTopic = topic.trim();

    if (
      selectedLectureIds.length === 0 &&
      selectedPresentationIds.length === 0 &&
      !cleanTopic &&
      !selectedCourseId && !additionalInstructions.trim() && exampleImages.length === 0
    ) {
      setError(
        "Please select a course, lecture, presentation, or enter a topic.",
      );
      return;
    }

    if (selectedQuestionTypes.length === 0) {
      setError("Please select at least one question type.");
      return;
    }

    try {
      setGenerating(true);
      setError("");
      resetExam();

      // Read the selection, then analyse only the parts that are not already saved.
      const hasSources = selectedLectureIds.length > 0 || selectedPresentationIds.length > 0 || Boolean(selectedCourseId);
      let skipped: string[] = [];
      if (hasSources) {
        const selection = {
          lectureIds: selectedLectureIds,
          presentationIds: selectedPresentationIds,
          ...(selectedCourseId ? { courseId: selectedCourseId } : {}),
        };
        const { problems } = await runMaterialPipeline({
          prepare: () => prepareExamMaterials({ data: selection }),
          analyse: (source, batchIndex) => analyzeExamMaterialBatch({ data: { kind: source.kind, id: source.id, batchIndex } }),
          onProgress: setBuildProgress,
        });
        skipped = problems.map((problem) => `"${problem.title}" was left out. ${problem.reason}`);
      } else {
        setBuildProgress({ stage: "writing", sourceCount: 0, reusedSources: 0, sourcesDone: 0, sourcesToAnalyse: 0, partsDone: 0, partsTotal: 0, currentTitle: "", problems: [] });
      }

      // The analysed parts are already saved, so a short Gemini limit here only repeats this last stage after a pause.
      const examRequest = {
        lectureIds: selectedLectureIds,
        presentationIds: selectedPresentationIds,
        ...(selectedCourseId ? { courseId: selectedCourseId } : {}),
        topic: cleanTopic,
        questionCount,
        difficulty,
        examLanguage,
        questionTypes: selectedQuestionTypes,
        additionalInstructions: additionalInstructions.trim(),
        exampleImages,
        includeVisuals,
      };
      const showWait = (until: number | null) => setBuildProgress((current) => (current ? { ...current, waitingUntil: until } : current));
      const result = await retryWhenLimited(() => generateMockExam({ data: examRequest }), { onWait: showWait });

      // Gemini asked for a pause while the visual questions were made: wait, then ask only for those. The text questions stay as they are.
      const visuals = await completeExamVisuals({
        questions: result.questions,
        retry: result.visualRetry,
        ask: (visualsOnly) => generateMockExam({ data: { ...examRequest, visualsOnly } }),
        add: (current, extra) => addVisualQuestions(current, extra, questionCount),
        onWait: showWait,
      });
      result.questions = visuals.questions;
      setVisualContinuation(visuals.retry ? { request: examRequest, retry: visuals.retry } : null);
      // Never present a short exam as complete: say how many are missing and offer to write only those.
      const shortBy = Math.max(0, questionCount - result.questions.length);
      if (shortBy > 0 && result.questionRetry) {
        setQuestionContinuation({ request: examRequest, retry: { ...result.questionRetry, count: shortBy }, requested: questionCount });
        setQuestionNotice(shortNotice(result.questions.length, questionCount, result.questionRetry.reason));
      } else {
        setQuestionContinuation(null);
        setQuestionNotice("");
      }
      if (visuals.missing > 0) {
        result.visualNotice = `${visuals.missing} visual question${visuals.missing === 1 ? "" : "s"} remain unfinished. Completed questions are preserved. Continue missing visuals to retry. ${visuals.notice ?? result.visualNotice ?? ""}`;
      } else if (visuals.notice && !visuals.questions.some((question) => question.visual)) {
        result.visualNotice = visuals.notice;
      }

      setBuildProgress((current) => (current ? { ...current, stage: "finishing" } : current));
      setQuestions(result.questions as Question[]);
      setVisualNotice(result.visualNotice ?? "");
      setSourceNotices([...new Set([...skipped, ...(result.sourceNotices ?? [])])]);
      setCoverageNote(
        result.processing?.mode === "staged"
          ? `Built from ${result.processing.sourceCount} source${result.processing.sourceCount === 1 ? "" : "s"}${
              result.processing.coveredSources > 0 ? `; questions refer to ${result.processing.coveredSources} of them` : ""
            }.${
              result.processing.omittedConcepts > 0
                ? ` ${result.processing.omittedConcepts} lower-priority concepts did not fit this exam — generate again or choose more questions to cover them.`
                : ""
            }`
          : "",
      );
      const fixedDeadline = examDeadline(timedMode, durationMinutes, Date.now());
      setDeadline(fixedDeadline);
      setRemainingSeconds(remainingExamSeconds(fixedDeadline, Date.now()));
      expiryHandled.current = false;
      setExamLectureIds(result.lectureIds);
      setExamPresentationIds([...selectedPresentationIds]);
      setExamCourseId(result.courseId ?? selectedCourseId ?? null);
      setExamTopic(cleanTopic || additionalInstructions.trim() || (exampleImages.length ? "Custom exam from image examples" : ""));
      setExamDifficulty(difficulty);
      setExamLanguageUsed(
        result.examLanguage ?? result.lectureLanguage ?? "",
      );
      setAnswers(new Array(result.questions.length).fill(""));
      setStudentOverrides(new Array(result.questions.length).fill(false));
      setExamSessionId(null);
      setDraftId(newWorkId());
    } catch (err) {
      console.error("Generate mock exam error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Could not generate your mock exam.",
      );
    } finally {
      setGenerating(false);
      setBuildProgress(null);
    }
  }

  function selectAnswer(index: number, answer: string) {
    if (submitted) return;

    setCurrentQuestion(index);
    setAnswers((current) => {
      const updated = [...current];
      updated[index] = answer;
      return updated;
    });
  }

  async function continueMissingQuestions() {
    if (!questionContinuation || continuingQuestions || continuingVisuals || submitted) return;
    const run = ++questionRun.current;
    const { request, retry, requested } = questionContinuation;
    setContinuingQuestions(true);
    setError("");
    try {
      const result = await continueAfterPause(
        () => generateMockExam({
          data: {
            ...request,
            moreQuestions: {
              blueprint: retry.blueprint,
              lectureLanguage: retry.lectureLanguage,
              count: retry.count,
              avoid: questions.map((item) => item.question.slice(0, 1000)).slice(-40),
            },
          },
        }),
        { label: "Your exam" },
      );
      if (run !== questionRun.current) return;
      // Only new questions are added at the end: existing questions, answers and the timer are untouched.
      const merged = appendNewQuestions(questions, result.questions as Question[], retry.count);
      const added = merged.length - questions.length;
      const stillMissing = retry.count - added;
      setQuestions(merged);
      setAnswers((current) => [...current, ...new Array<string>(added).fill("")]);
      setStudentOverrides((current) => [...current, ...new Array<boolean>(added).fill(false)]);
      if (stillMissing > 0) {
        setQuestionContinuation({ request, retry: { ...retry, count: stillMissing }, requested });
        setQuestionNotice(shortNotice(merged.length, requested, result.questionRetry?.reason ?? null));
      } else {
        setQuestionContinuation(null);
        setQuestionNotice(`All ${requested} questions are ready. Your earlier questions and answers are unchanged.`);
      }
    } catch (err) {
      if (run !== questionRun.current) return;
      setQuestionNotice(`${shortNotice(questions.length, requested, err instanceof Error ? err.message : null)}`);
    } finally {
      setContinuingQuestions(false);
    }
  }

  async function continueMissingVisuals() {
    if (!visualContinuation || continuingVisuals || continuingQuestions || submitted) return;
    const run = ++visualRun.current;
    setContinuingVisuals(true);
    try {
      const result = await completeExamVisuals({
        questions,
        retry: { ...visualContinuation.retry, waitMs: 0 },
        ask: (visualsOnly) => generateMockExam({ data: { ...visualContinuation.request, visualsOnly } }),
        add: appendMissingVisualQuestions,
      });
      if (run !== visualRun.current) return;
      const added = result.questions.length - questions.length;
      setQuestions(result.questions);
      setAnswers((current) => [...current, ...new Array<string>(added).fill("")]);
      setStudentOverrides((current) => [...current, ...new Array<boolean>(added).fill(false)]);
      setVisualContinuation(result.retry ? { ...visualContinuation, retry: result.retry } : null);
      setVisualNotice(result.missing ? `${result.missing} visual question(s) still pending. Completed questions and answers are kept. Continue again later. ${result.notice ?? ""}` : "Missing visuals added. Your existing questions, answers and deadline are unchanged.");
    } finally {
      setContinuingVisuals(false);
    }
  }

  function selectMatchingAnswer(
    questionIndex: number,
    left: string,
    right: string,
  ) {
    const current = parseMatchingAnswer(answers[questionIndex] ?? "");
    const updated = {
      ...current,
      [left]: right,
    };

    selectAnswer(questionIndex, JSON.stringify(updated));
  }

  function isMatchingComplete(question: Question, answer: string) {
    if (question.type !== "matching") return true;

    const pairs = question.pairs ?? [];
    if (pairs.length === 0) return Boolean(answer.trim());

    const selected = parseMatchingAnswer(answer);
    return pairs.every((pair) => Boolean(selected[pair.left]));
  }

  async function submitExam(expired = false) {
    if (submitted || saving) return;
    if (!expired && (
      questions.some((question, index) => {
        const answer = answers[index] ?? "";
        return (
          !answer.trim() ||
          !isMatchingComplete(question, answer)
        );
      })
    )) {
      setError("Please answer every question before submitting.");
      return;
    }

    setError("");
    setSubmitted(true);
    visualRun.current += 1;
    questionRun.current += 1;
    if (expired) setTimeExpired(true);
    await saveCompletedExam(questions.map((_, index) => answers[index] ?? ""));
  }

  useEffect(() => { expireExam.current = () => { void submitExam(true); }; });
  useEffect(() => {
    if (deadline === null || submitted || questions.length === 0) return;
    const tick = () => {
      const now = Date.now();
      setRemainingSeconds(remainingExamSeconds(deadline, now));
      if (examExpired(deadline, now) && !expiryHandled.current) {
        expiryHandled.current = true;
        expireExam.current();
      }
    };
    tick();
    const interval = window.setInterval(tick, 250);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", tick); document.removeEventListener("visibilitychange", tick); };
  }, [deadline, submitted, questions.length]);

  async function saveCompletedExam(completedAnswers: string[]) {
    if (savingRef.current || saved || questions.length === 0) return;

    try {
      savingRef.current = true;
      setSaving(true);
      setError("");

      const savedAnswers: SavedAnswer[] = completedAnswers.map(
        (answer, index) => {
          const systemCorrect =
            questions[index] !== undefined &&
            isQuestionCorrect(questions[index], answer);

          const studentOverride = studentOverrides[index] === true;

          return {
            answer,
            systemCorrect,
            studentOverride,
            isCorrect: systemCorrect || studentOverride,
            originalCorrect: systemCorrect || studentOverride,
            mistakeCorrected: false,
          };
        },
      );

      setSavedExamAnswers(savedAnswers);
      setReviewDraftAnswers(savedAnswers.map((item) => item.answer));

      // Sent with this exam's own id, so repeating it after a dropped connection cannot save it twice.
      const result = await retrySave(() => saveExamSession({
        data: {
          ...(isWorkId(draftId) ? { clientId: draftId } : {}),
          courseId: examCourseId,
          lectureIds: examLectureIds,
          presentationIds: examPresentationIds,
          topic: examTopic,
          difficulty: examDifficulty,
          questions: questions as unknown as Json[],
          answers: savedAnswers as unknown as Json[],
          totalQuestions: questions.length,
          correctAnswers: savedAnswers.filter(
            (answer) => answer.isCorrect,
          ).length,
        },
      }));

      setExamSessionId(result.session.id);
      setSaved(true);
      await refreshHistory();
    } catch (err) {
      console.error("Save exam session error:", err);
      setError(
        "Your results are kept on this device, but could not be saved to your history. Check your connection and press Save results.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function toggleStudentOverride(index: number) {
    const question = questions[index];
    const answer = answers[index] ?? "";

    if (
      !question ||
      !answer.trim() ||
      isQuestionCorrect(question, answer) ||
      saving
    ) {
      return;
    }

    const updatedOverrides = [...studentOverrides];
    updatedOverrides[index] = !updatedOverrides[index];

    if (examSessionId) {
      try {
        setSaving(true);
        setError("");

        const updatedAnswers: SavedAnswer[] = answers.map(
          (item, answerIndex) => {
            const systemCorrect =
              questions[answerIndex] !== undefined &&
              isQuestionCorrect(questions[answerIndex], item);

            const studentOverride =
              updatedOverrides[answerIndex] === true;

            const previous = savedExamAnswers[answerIndex];

            return {
              answer: item,
              systemCorrect,
              studentOverride,
              isCorrect: systemCorrect || studentOverride,
              originalCorrect:
                systemCorrect ||
                studentOverride ||
                previous?.originalCorrect === true,
              mistakeCorrected: previous?.mistakeCorrected === true,
            };
          },
        );

        const updatedCorrectCount = updatedAnswers.filter(
          (item) => item.isCorrect || item.mistakeCorrected,
        ).length;

        await updateExamSessionReview({
          data: {
            sessionId: examSessionId,
            answers: updatedAnswers as unknown as Json[],
            correctAnswers: updatedCorrectCount,
          },
        });

        setStudentOverrides(updatedOverrides);
        setSavedExamAnswers(updatedAnswers);
        await refreshHistory();
      } catch (err) {
        console.error("Failed to update exam review:", err);
        setError(
          "Could not update your saved result. Please try again.",
        );
      } finally {
        setSaving(false);
      }

      return;
    }

    setStudentOverrides(updatedOverrides);
  }

  function renderQuestionInput(question: Question, index: number) {
    const answer = answers[index] ?? "";

    if (question.type === "multiple_choice") {
      return (
        <div className="space-y-2">
          {(question.options ?? []).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => selectAnswer(index, option)}
              className={`w-full text-left rounded-xl border p-3 transition ${
                answer === option
                  ? "border-primary bg-primary/10"
                  : "hover:bg-muted"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="font-medium">
                  {answer === option ? "●" : "○"}
                </span>
                {option}
              </span>
            </button>
          ))}
        </div>
      );
    }

    if (question.type === "matching") {
      const selected = parseMatchingAnswer(answer);
      const pairs = question.pairs ?? [];
      const matchingOptions = question.matchingOptions ?? [];

      return (
        <div className="space-y-3">
          {pairs.map((pair, pairIndex) => (
            <div
              key={`${pair.left}-${pairIndex}`}
              className="rounded-xl border p-3"
            >
              <p className="font-medium text-sm mb-2">{pair.left}</p>
              <select
                value={selected[pair.left] ?? ""}
                onChange={(event) =>
                  selectMatchingAnswer(
                    index,
                    pair.left,
                    event.target.value,
                  )
                }
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
              >
                <option value="">Choose a match...</option>
                {matchingOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      );
    }

    const placeholders: Record<QuestionType, string> = {
      multiple_choice: "",
      fill_blank: "Type the missing word or expression...",
      complete_sentence: "Complete the sentence...",
      correct_mistake: "Write the corrected sentence...",
      matching: "",
      translation: "Write your translation...",
      short_answer: "Write your answer...",
    };

    return (
      <textarea
        value={answer}
        onChange={(event) => selectAnswer(index, event.target.value)}
        placeholder={placeholders[question.type]}
        rows={question.type === "short_answer" ? 4 : 2}
        maxLength={2000}
        className="w-full rounded-xl border-2 border-pink-200 bg-pink-50/40 px-4 py-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-200 focus-visible:border-pink-300"
      />
    );
  }

  return (
    <Shell title="Exam Preparation">
      {loading ? (
        <div className="panel text-center">
          Loading your courses and exam history...
        </div>
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>Prepare for your exams.</h1>
              <p className="sub">
                Test your knowledge with AI-generated mock exams based on
                your lectures, presentations, or chosen topics.
              </p>
            </div>
            <span className="badge">
              <GraduationCap size={14} className="mr-1" />
              AI Exam Prep
            </span>
          </div>

          {questions.length === 0 ? (
            <div className="panel">
              <div className="flex items-center gap-3 mb-5">
                <BookOpen size={22} />
                <div>
                  <h2 className="font-semibold">Create a mock exam</h2>
                  <p className="sub text-sm">
                    Choose your study material and exam settings.
                  </p>
                </div>
              </div>

              <div className="field mb-5">
                <label className="block mb-3">
                  1. Based on Lectures
                </label>
                <p className="sub text-sm mb-3">
                  Select one or more saved lecture transcripts.
                </p>

                {availableLectures.length === 0 ? (
                  <p className="small">No saved lectures available yet.</p>
                ) : (
                  <div className="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory">
                    {availableLectures.map((lecture) => (
                      <label
                        key={lecture.id}
                        className="flex min-w-[260px] max-w-[300px] shrink-0 snap-start items-start gap-3 rounded-xl border p-4 cursor-pointer hover:bg-pink-50/50 transition"
                      >
                        <input
                          type="checkbox"
                          className="!w-4 !h-4 shrink-0 mt-1"
                          checked={selectedLectureIds.includes(lecture.id)}
                          onChange={(event) => {
                            setSelectedLectureIds((current) =>
                              event.target.checked
                                ? [...current, lecture.id]
                                : current.filter(
                                    (id) => id !== lecture.id,
                                  ),
                            );
                            resetExam();
                          }}
                        />
                        <span className="text-sm font-medium min-w-0 break-words">
                          {lecture.title}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="field mb-5">
                <label className="block mb-3">
                  2. Based on Presentations
                </label>
                <p className="sub text-sm mb-3">
                  Open a course to choose its presentations, or upload a
                  new PDF, PPT, or PPTX file.
                </p>

                <input
                  ref={presentationFileInputRef}
                  type="file"
                  accept=".pdf,.ppt,.pptx"
                  className="hidden"
                  onChange={handlePresentationUpload}
                />

                <Button
                  type="button"
                  variant="outline"
                  className="w-full mb-3 border-pink-200 bg-pink-50 text-pink-700 hover:bg-pink-100 hover:text-pink-800"
                  onClick={() =>
                    presentationFileInputRef.current?.click()
                  }
                  disabled={isUploadingPresentation}
                >
                  {isUploadingPresentation
                    ? "Uploading presentation..."
                    : openPresentationGroup &&
                        openPresentationGroup.key !== "uncategorized"
                      ? `Upload Presentation to ${openPresentationGroup.name}`
                      : "Upload Presentation"}
                </Button>

                <p className="small mb-3">
                  PDF, PPT, PPTX · Maximum size: 20 MB
                </p>

                {presentationUploadError && (
                  <p
                    className="text-sm text-destructive mb-3"
                    role="alert"
                  >
                    {presentationUploadError}
                  </p>
                )}

                {presentationUploadMessage && (
                  <p className="text-sm text-primary mb-3">
                    {presentationUploadMessage}
                  </p>
                )}

                {availablePresentations.length === 0 ? (
                  <p className="small">
                    No presentations available yet.
                  </p>
                ) : openPresentationGroup ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setOpenPresentationCourse(null)}
                      >
                        <ArrowLeft size={15} /> All courses
                      </Button>
                      <span className="font-semibold text-sm">
                        {openPresentationGroup.name}
                      </span>
                      <button
                        type="button"
                        className="text-xs text-primary font-medium"
                        onClick={() => {
                          const ids = openPresentationGroup.items.map((item) => item.id);
                          const allSelected = ids.every((id) => selectedPresentationIds.includes(id));
                          setSelectedPresentationIds((current) =>
                            allSelected ? current.filter((id) => !ids.includes(id)) : [...new Set([...current, ...ids])],
                          );
                          resetExam();
                        }}
                      >
                        {openPresentationGroup.items.every((item) => selectedPresentationIds.includes(item.id))
                          ? "Clear this course"
                          : "Select whole course"}
                      </button>
                    </div>
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {openPresentationGroup.items.map((presentation) => (
                        <label
                          key={presentation.id}
                          className="flex items-center gap-3 rounded-xl border p-3 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            className="!w-4 !h-4 shrink-0"
                            checked={selectedPresentationIds.includes(
                              presentation.id,
                            )}
                            onChange={(event) => {
                              setSelectedPresentationIds((current) =>
                                event.target.checked
                                  ? [...current, presentation.id]
                                  : current.filter(
                                      (id) => id !== presentation.id,
                                    ),
                              );
                              resetExam();
                            }}
                          />
                          <span className="text-sm font-medium min-w-0 flex-1 break-words">
                            {presentation.file_name}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="course-card-grid">
                    {presentationGroups.map((group) => {
                      const selectedInGroup = group.items.filter((item) =>
                        selectedPresentationIds.includes(item.id),
                      ).length;

                      return (
                        <button
                          type="button"
                          key={group.key}
                          className="course-card"
                          onClick={() => setOpenPresentationCourse(group.key)}
                        >
                          <span className="icon-box lilac">
                            <BookOpen size={18} />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold text-sm break-words">
                              {group.name}
                            </span>
                            <span className="small block mt-1">
                              {group.items.length} presentation
                              {group.items.length === 1 ? "" : "s"}
                              {selectedInGroup > 0
                                ? ` · ${selectedInGroup} selected`
                                : ""}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="field mb-5">
                <label htmlFor="exam-topic">
                  3. Based on Topic
                </label>
                <p className="sub text-sm mb-3">
                  Enter any topic you want to study. You can combine it
                  with lectures or presentations.
                </p>
                <textarea
                  id="exam-topic"
                  value={topic}
                  onChange={(event) => {
                    setTopic(event.target.value);
                    resetExam();
                  }}
                  placeholder="Example: Supply and demand, opportunity cost, market equilibrium..."
                  rows={3}
                  maxLength={500}
                  className="w-full rounded-xl border-2 border-pink-200 bg-pink-50/60 px-4 py-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-200 focus-visible:border-pink-300"
                />
                <p className="small mt-1">
                  {topic.length}/500 characters
                </p>
              </div>

              <div className="border-t pt-5 mt-5">
                <div className="flex items-center gap-2 mb-4">
                  <Sparkles size={19} />
                  <h3 className="font-semibold">Exam Settings</h3>
                </div>

                <fieldset className="field mb-5">
                  <legend className="font-semibold text-sm mb-3">Exam timing</legend>
                  <div className="flex gap-3"><Button type="button" variant={!timedMode ? "secondary" : "outline"} onClick={() => setTimedMode(false)}>Untimed</Button><Button type="button" variant={timedMode ? "secondary" : "outline"} onClick={() => setTimedMode(true)}><Clock size={16} />Timed</Button></div>
                  {timedMode && <><label htmlFor="exam-duration">Duration (minutes)</label><input id="exam-duration" type="number" min={1} max={240} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} /></>}
                </fieldset>
                <div className="field mb-5">
                  <label htmlFor="exam-language">Exam language</label>
                  <p className="sub text-sm mb-2">
                    Automatically detect the source language or choose
                    another language.
                  </p>
                  <select
                    id="exam-language"
                    value={examLanguage}
                    onChange={(event) => {
                      setExamLanguage(event.target.value as ExamLanguage);
                      resetExam();
                    }}
                  >
                    {languageOptions.map((language) => (
                      <option key={language.value} value={language.value}>
                        {language.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field mb-5">
                  <label htmlFor="exam-count">Number of questions</label>
                  <select
                    id="exam-count"
                    value={questionCount}
                    onChange={(event) => {
                      setQuestionCount(Number(event.target.value));
                      resetExam();
                    }}
                  >
                    {[5, 10, 15, 20].map((count) => (
                      <option key={count} value={count}>
                        {count} questions
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field mb-5">
                  <label htmlFor="exam-difficulty">Difficulty</label>
                  <select
                    id="exam-difficulty"
                    value={difficulty}
                    onChange={(event) => {
                      setDifficulty(event.target.value as Difficulty);
                      resetExam();
                    }}
                  >
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>

                <div className="field mb-5">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <label>Question types</label>
                    <button
                      type="button"
                      className="text-xs text-primary font-medium"
                      onClick={() => {
                        setSelectedQuestionTypes(
                          selectedQuestionTypes.length ===
                            questionTypeOptions.length
                            ? []
                            : questionTypeOptions.map((item) => item.value),
                        );
                        resetExam();
                      }}
                    >
                      {selectedQuestionTypes.length ===
                      questionTypeOptions.length
                        ? "Clear all"
                        : "Select all"}
                    </button>
                  </div>

                  <p className="sub text-sm mb-3">
                    Choose the formats you want to practise.
                  </p>

                  <div className="space-y-2">
                    {questionTypeOptions.map((item) => (
                      <label
                        key={item.value}
                        className="flex items-start gap-3 rounded-xl border p-3 cursor-pointer hover:bg-pink-50/50 transition"
                      >
                        <input
                          type="checkbox"
                          className="!w-4 !h-4 shrink-0 mt-1"
                          checked={selectedQuestionTypes.includes(item.value)}
                          onChange={() => toggleQuestionType(item.value)}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">
                            {item.label}
                          </span>
                          <span className="block text-xs sub mt-1">
                            {item.description}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>

                  <p className="small mt-2">
                    {selectedQuestionTypes.length} of 7 formats selected
                  </p>
                </div>

                <div className="field mb-5">
                  <label htmlFor="exam-instructions">
                    Custom Exam Requirements
                  </label>

                  <p className="sub text-sm mb-2">
                    Tell AI exactly how your exam should be structured.
                    Your requirements will be treated as mandatory whenever
                    they are compatible with your selected settings and study
                    materials.
                  </p>

                  <textarea
                    id="exam-instructions"
                    value={additionalInstructions}
                    onChange={(event) => {
                      setAdditionalInstructions(event.target.value);
                      resetExam();
                    }}
                    placeholder={
                      "Examples:\n• Every multiple-choice question must have exactly 4 answer options.\n• Clearly explain what I need to do in every question.\n• Include at least 5 grammar questions.\n• Do not use short-answer questions.\n• Make the questions more challenging.\n• Include questions where I have to write the answer myself."
                    }
                    rows={5}
                    maxLength={2000}
                    className="w-full rounded-xl border-2 border-pink-200 bg-pink-50/60 px-4 py-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-200 focus-visible:border-pink-300"
                  />

                  <p className="small mt-1">
                    {additionalInstructions.length}/2000 characters
                  </p>
                </div>
              </div>

              <CustomLearningInputs images={exampleImages} onImagesChange={setExampleImages} includeVisuals={includeVisuals} onVisualsChange={setIncludeVisuals} disabled={generating} />
              <div className="small mb-4 space-y-1">
                <p>{selectedLectures.length} lecture(s) selected</p>
                <p>
                  {selectedPresentations.length} presentation(s) selected
                </p>
                <p>
                  {topic.trim() ? "Topic added" : "No topic added"}
                </p>
              </div>

              <ExamBuildProgress progress={generating ? buildProgress : null} />
              {!generating && (
                <ErrorState
                  message={error}
                  onRetry={aiFailureKindFromMessage(error) ? () => void startExam() : undefined}
                />
              )}

              <Button
                className="w-full mt-4"
                onClick={() => void startExam()}
                disabled={
                  generating ||
                  selectedQuestionTypes.length === 0 ||
                  (selectedLectureIds.length === 0 &&
                    selectedPresentationIds.length === 0 &&
                    !topic.trim() &&
                    !selectedCourseId && !additionalInstructions.trim() && exampleImages.length === 0) ||
                  (timedMode && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 240))
                }
              >
                <Sparkles size={16} />
                {generating ? "Generating exam..." : "Generate Mock Exam"}
              </Button>
            </div>
          ) : !submitted ? (
            <div className="panel">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
                <div>
                  <h2 className="font-semibold">Mock Exam</h2>
                  <p className="sub text-sm">
                    Answer all questions. Correct answers will be shown
                    after submission.
                  </p>
                  {examLanguageUsed && (
                    <p className="small mt-2">
                      Exam language: {examLanguageUsed}
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <span className="badge">
                    {answeredCount}/{questions.length} answered
                  </span>
                  <SaveStatus state={autosave.state} onRetry={autosave.retry} savedLabel="Answers saved on this device" />
                </div>
              </div>

              {restoredAt !== null && (
                <div className="restore-note" role="status">
                  <div>
                    <p>
                      <strong>Your unfinished exam was restored.</strong> Last saved {new Date(restoredAt).toLocaleString()}. Nothing has been submitted.
                    </p>
                    {expiredAway ? (
                      <p>The time limit ran out while you were away. Your answers are kept — submit when you are ready. Unanswered questions will count as incorrect.</p>
                    ) : deadline !== null ? (
                      <p>The exam clock kept running while you were away.</p>
                    ) : null}
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setRestoredAt(null)}>Dismiss</Button>
                </div>
              )}

              <div className="h-2 rounded-full bg-muted overflow-hidden mb-7">
                <div
                  className="h-full bg-primary rounded-full transition-all"
                  style={{
                    width: `${
                      (answeredCount / questions.length) * 100
                    }%`,
                  }}
                />
              </div>

              {questionNotice && (
                <p className="empty-note mb-5" role="status">
                  {questionNotice}
                </p>
              )}
              {questionContinuation && !submitted && (
                <Button variant="outline" className="mb-5 mr-2" disabled={continuingQuestions || continuingVisuals} onClick={() => void continueMissingQuestions()}>
                  <RefreshCw size={16} />
                  {continuingQuestions ? "Writing the missing questions…" : `Continue generating (${questionContinuation.retry.count} missing)`}
                </Button>
              )}
              {visualNotice && (
                <p className="empty-note mb-5" role="status">
                  {visualNotice}
                </p>
              )}
              {visualContinuation && !submitted && <Button variant="outline" className="mb-5" disabled={continuingVisuals} onClick={() => void continueMissingVisuals()}><RefreshCw size={16} />{continuingVisuals ? "Continuing missing visuals…" : `Continue missing visuals (${visualContinuation.retry.count})`}</Button>}
              {(coverageNote || sourceNotices.length > 0) && (
                <div className="empty-note mb-5" role="status">
                  {coverageNote && <p>{coverageNote}</p>}
                  {sourceNotices.length > 0 && (
                    <ul className="exam-source-notices">
                      {sourceNotices.map((notice) => (
                        <li key={notice}><AlertCircle size={14} className="shrink-0" aria-hidden /><span className="min-w-0 break-words">{notice}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {remainingSeconds !== null && <div className={`exam-countdown ${remainingSeconds <= 60 ? "urgent" : ""}`} role="timer" aria-label="Remaining exam time"><span className="flex items-center gap-2"><Clock size={17} />Time remaining</span><strong>{Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, "0")}</strong></div>}
              <div className="space-y-7">
                {questions.map((question, index) => (
                  <div
                    key={index}
                    id={`exam-question-${index}`}
                    className="rounded-xl border p-4 scroll-mt-28"
                  >
                    <div className="flex justify-between items-center gap-3 mb-3">
                      <span className="eyebrow text-primary">
                        QUESTION {index + 1}
                      </span>
                      <span className="small">
                        {answers[index]?.trim()
                          ? "Answered"
                          : "Not answered"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-xs rounded-full bg-pink-50 text-pink-700 px-3 py-1 font-medium">
                        {questionTypeLabels[question.type] ?? "Question"}
                      </span>
                    </div>

                    <h3 className="font-semibold mb-4 whitespace-pre-wrap">
                      {question.question}
                    </h3>
                    <QuestionVisual
                      question={question}
                      subject={examTopic}
                      onVisual={(visual) => setQuestions((current) => replaceQuestionVisual(current, index, visual))}
                    />
                    {renderQuestionInput(question, index)}
                    <AskLexiButton className="mt-3" label="Ask Lexi for a hint" quote={question.question} context={{ kind: "exam", guard: LEXI_EXAM_GUARD, details: [
                      { label: `Question ${index + 1}`, text: question.question },
                      ...(question.options?.length ? [{ label: "Answer options", text: question.options.join(" | ") }] : []),
                      ...(question.sourceRefs?.length ? [{ label: "Source", text: question.sourceRefs.join("; ") }] : []),
                    ] }} />
                  </div>
                ))}
              </div>

              {error && (
                <p
                  className="text-sm text-destructive mt-5"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <Button
                className="w-full mt-6"
                onClick={() => void submitExam(expiredAway)}
                disabled={
                  !expiredAway && (
                  answeredCount !== questions.length ||
                  questions.some(
                    (question, index) =>
                      !isMatchingComplete(
                        question,
                        answers[index] ?? "",
                      ),
                  ))
                }
              >
                Submit Exam
              </Button>

              <p className="small text-center mt-3">
                You won't be able to change your answers after submission.
              </p>

              <div className="mt-5 pt-4 border-t text-center">
                <p className="small mb-2">
                  Your answers are saved on this device as you go, so you can reload or come back later and continue.
                </p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmAbandon(true)}>
                  <X size={15} /> Abandon Exam
                </Button>
              </div>
            </div>
          ) : (
            <div className="panel">
              <div className="text-center mb-7">
                <div className="flex justify-center mb-4">
                  <Trophy size={42} className="text-primary" />
                </div>

                <h2 className="text-2xl font-semibold mb-2">
                  {timeExpired ? "Time is up — exam completed!" : "Exam completed!"}
                </h2>

                <p className="sub">
                  {saved
                    ? "Your results have been saved."
                    : saving
                      ? "Saving your results…"
                      : "Your results are ready, but are not in your history yet."}
                </p>
                {!saved && !saving && (
                  <Button type="button" variant="outline" className="mt-3" onClick={() => void saveCompletedExam(questions.map((_, index) => answers[index] ?? ""))}>
                    <RefreshCw size={16} /> Save Results
                  </Button>
                )}

                {examLanguageUsed && (
                  <p className="small mt-2">
                    Exam language: {examLanguageUsed}
                  </p>
                )}

                <div className="rounded-xl bg-muted p-5 mt-5">
                  <p className="text-4xl font-bold mb-2">{accuracy}%</p>
                  <p className="font-medium">
                    {correctCount} of {questions.length} correct answers
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 mb-6">
                <div className="flex-1 rounded-xl border p-3 text-center">
                  <p className="text-xl font-semibold">{questions.length}</p>
                  <p className="small">Questions</p>
                </div>
                <div className="flex-1 rounded-xl border p-3 text-center">
                  <p className="text-xl font-semibold">{correctCount}</p>
                  <p className="small">Correct</p>
                </div>
                <div className="flex-1 rounded-xl border p-3 text-center">
                  <p className="text-xl font-semibold">{mistakes.length}</p>
                  <p className="small">Mistakes</p>
                </div>
              </div>

              {!saved && (
                <div className="mb-5">
                  {error && (
                    <p
                      className="text-sm text-destructive mb-3"
                      role="alert"
                    >
                      {error}
                    </p>
                  )}
                  <Button
                    className="w-full"
                    onClick={() => void saveCompletedExam(answers)}
                    disabled={saving}
                  >
                    <RefreshCw size={16} />
                    {saving ? "Saving results..." : "Retry Saving Results"}
                  </Button>
                </div>
              )}

              <Button
                className="w-full mb-3"
                variant="outline"
                onClick={() => setShowReview((current) => !current)}
              >
                <AlertCircle size={16} />
                {showReview ? "Hide Answer Review" : "Review Answers"}
              </Button>

              {error && (
                <p className="text-sm text-destructive mb-3" role="alert">
                  {error}
                </p>
              )}

              {showReview && (
                <>
                  <div className="space-y-4 mt-5">
                    {questions.map((question, index) => {
                      const systemCorrect = isQuestionCorrect(
                        question,
                        answers[index] ?? "",
                      );

                      const studentOverride =
                        studentOverrides[index] === true;
                      const isCorrect = systemCorrect || studentOverride;

                      return (
                        <div
                          key={index}
                          className="rounded-xl border p-4"
                        >
                          <div className="flex items-center gap-2 mb-3">
                            {isCorrect ? (
                              <Check
                                size={17}
                                className="text-primary"
                              />
                            ) : (
                              <X
                                size={17}
                                className="text-destructive"
                              />
                            )}
                            <span className="eyebrow">
                              QUESTION {index + 1}
                            </span>
                          </div>

                          <p className="text-xs text-primary font-medium mb-2">
                            {questionTypeLabels[question.type] ?? "Question"}
                          </p>

                          <h3 className="font-semibold mb-3 whitespace-pre-wrap">
                            {question.question}
                          </h3>
                          <EducationalVisual visual={question.visual} />

                          <p className="text-sm mb-2 whitespace-pre-wrap">
                            Your answer:{" "}
                            <span className="font-medium">
                              {getQuestionAnswerLabel(
                                question,
                                answers[index] ?? "",
                              )}
                            </span>
                          </p>

                          {savedExamAnswers[index] &&
                            !savedExamAnswers[index].originalCorrect &&
                            !savedExamAnswers[index].studentOverride &&
                            !savedExamAnswers[index].mistakeCorrected && (
                              <div className="mt-4 rounded-xl border border-pink-200 bg-pink-50/40 p-3">
                                <p className="text-sm font-medium text-pink-800 mb-2">
                                  Try again — correct your answer:
                                </p>
                                <textarea
                                  value={reviewDraftAnswers[index] ?? ""}
                                  onChange={(event) => {
                                    const updated = [...reviewDraftAnswers];
                                    updated[index] = event.target.value;
                                    setReviewDraftAnswers(updated);
                                  }}
                                  rows={2}
                                  className="w-full rounded-xl border bg-card px-3 py-2 text-sm"
                                  placeholder="Enter your corrected answer..."
                                />
                              </div>
                            )}

                          {savedExamAnswers[index]?.mistakeCorrected && (
                            <p className="text-sm text-primary font-medium mt-3">
                              ✓ Mistake corrected — extra point earned!
                            </p>
                          )}

                          {!systemCorrect && (
                            <div className="space-y-3">
                              <p className="text-sm mb-2 whitespace-pre-wrap">
                                System's expected answer:{" "}
                                <span className="font-medium">
                                  {question.type === "matching" &&
                                  question.pairs?.length
                                    ? question.pairs
                                        .map(
                                          (pair) =>
                                            `${pair.left} → ${pair.right}`,
                                        )
                                        .join("\n")
                                    : [
                                        question.correctAnswer,
                                        ...(question.acceptedAnswers ?? []),
                                      ].join(
                                        "\n\nAlternative answers:\n",
                                      )}
                                </span>
                              </p>

                              {!studentOverride &&
                                answers[index]?.trim() && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    className="w-full border-pink-200 text-pink-700 hover:bg-pink-50"
                                    disabled={saving}
                                    onClick={() =>
                                      void toggleStudentOverride(index)
                                    }
                                  >
                                    <Check size={16} />
                                    I believe my answer is also correct
                                  </Button>
                                )}

                              {studentOverride && (
                                <div className="rounded-xl bg-pink-50 border border-pink-200 p-3">
                                  <p className="text-sm font-medium text-pink-800">
                                    <Check size={15} className="inline mr-1" />
                                    You marked this answer as correct.
                                  </p>
                                  <button
                                    type="button"
                                    className="text-xs text-pink-700 underline mt-2"
                                    disabled={saving}
                                    onClick={() =>
                                      void toggleStudentOverride(index)
                                    }
                                  >
                                    Undo my decision
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          <AskLexiButton className="mb-2" label="Ask Lexi about this answer" quote={question.question} context={{ kind: "exam", details: [
                            { label: `Question ${index + 1}`, text: question.question },
                            ...(question.options?.length ? [{ label: "Answer options", text: question.options.join(" | ") }] : []),
                            { label: "Student's answer", text: getQuestionAnswerLabel(question, answers[index] ?? "") || "No answer given" },
                            { label: "Correct answer", text: getQuestionAnswerLabel(question, question.correctAnswer) },
                            { label: "Marked as", text: isCorrect ? "correct" : "incorrect" },
                            ...(question.explanation ? [{ label: "Explanation shown to the student", text: question.explanation }] : []),
                            ...(question.sourceRefs?.length ? [{ label: "Source", text: question.sourceRefs.join("; ") }] : []),
                          ] }} />
                          {question.explanation && (
                            <p className="sub text-sm mt-3">
                              {question.explanation}
                            </p>
                          )}
                          {question.sourceRefs && question.sourceRefs.length > 0 && (
                            <p className="exam-source-refs">
                              Source: {question.sourceRefs.join("; ")}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {savedExamAnswers.some(
                    (item) =>
                      !item.originalCorrect &&
                      !item.studentOverride &&
                      !item.mistakeCorrected,
                  ) && (
                    <Button
                      className="w-full mt-4"
                      onClick={() => void submitReviewCorrections()}
                      disabled={saving}
                    >
                      {saving
                        ? "Saving corrections..."
                        : "Check & Save Corrections"}
                    </Button>
                  )}
                </>
              )}

              <Button
                className="w-full mt-5"
                onClick={() => (saved ? resetExam() : setConfirmAbandon(true))}
              >
                <RefreshCw size={16} />
                Create Another Exam
              </Button>
            </div>
          )}

          <div className="panel mt-6">
            <div className="flex items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <History size={21} />
                <div>
                  <h2 className="font-semibold">Exam History</h2>
                  <p className="sub text-sm">
                    Your previous mock exam results.
                  </p>
                </div>
              </div>
              <span className="badge">{sessions.length} exams</span>
            </div>
            {unfinished && sessions.length > 0 && (
              <p className="small mb-4">Finish or abandon your current exam to open a past one.</p>
            )}

            {historyLoading ? (
              <p className="sub text-sm">Loading exam history...</p>
            ) : sessions.length === 0 ? (
              <div className="text-center py-6">
                <Clock size={28} className="mx-auto mb-3 opacity-60" />
                <p className="font-medium">No exams yet</p>
                <p className="sub text-sm mt-1">
                  Your completed mock exams will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => {
                  const course = courses.find(
                    (item) => item.id === session.course_id,
                  );

                  const currentCorrectAnswers =
                    session.current_correct_answers ??
                    session.correct_answers;

                  const sessionAccuracy =
                    session.total_questions > 0
                      ? Math.round(
                          (currentCorrectAnswers /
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
                            {course?.name ??
                              (session.course_id
                                ? "Course"
                                : "Multiple courses")}
                          </h3>
                          <p className="sub text-sm mt-1">
                            {session.total_questions} questions
                          </p>
                          <p className="small mt-2">
                            {formatSessionDate(session.created_at)}
                          </p>
                        </div>

                        <div className="text-right">
                          <div className="flex items-center justify-end gap-1 font-semibold">
                            <Trophy size={15} />
                            {sessionAccuracy}%
                          </div>
                          <p className="small mt-1">
                            Current: {currentCorrectAnswers}/
                            {session.total_questions}
                          </p>
                          <p className="small">
                            Original: {session.correct_answers}/
                            {session.total_questions}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full"
                          disabled={unfinished}
                          title={unfinished ? "Finish or abandon your current exam first" : undefined}
                          onClick={() => openExamSession(session)}
                        >
                          <History size={16} />
                          Open Exam & Review
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
      <LeaveGuard
        when={generating}
        title="Leave while your exam is being created?"
        text="The exam is still being written. If you leave now, it stops and you will need to generate it again."
        leaveLabel="Leave"
        stayLabel="Keep waiting"
      />
      <ConfirmDialog
        open={confirmAbandon}
        title={submitted ? "Discard these results?" : "Abandon this exam?"}
        text={submitted
          ? "These results are not in your exam history yet. If you continue, they are deleted from this device and cannot be recovered."
          : "Your answers will be deleted from this device and nothing will be added to your exam history. This cannot be undone."}
        confirmLabel={submitted ? "Discard Results" : "Abandon Exam"}
        cancelLabel={submitted ? "Keep Results" : "Continue Exam"}
        onConfirm={abandonExam}
        onCancel={() => setConfirmAbandon(false)}
      />
    </Shell>
  );
}
