
import { createServerFn } from "@tanstack/react-start";
import { isWorkId } from "@/lib/work-drafts";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import type { Json } from "@/integrations/supabase/types";

// --------------------------------------------------
// VOCABULARY PRACTICE — existing progress
// --------------------------------------------------

export const getPracticeProgress = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("practice_progress")
      .select(
        "id, lecture_id, term, attempts, correct_answers, needs_review, updated_at",
      )
      .eq("user_id", context.userId);

    if (error) {
      console.error("Failed to load practice progress:", error.message);
      throw new Error("Could not load your practice progress.");
    }

    return data;
  });

export const savePracticeAnswer = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      term: string;
      isCorrect: boolean;
    }) => {
      if (!data.lectureId.trim()) {
        throw new Error("Invalid lecture.");
      }

      if (!data.term.trim()) {
        throw new Error("Invalid academic term.");
      }

      if (typeof data.isCorrect !== "boolean") {
        throw new Error("Invalid answer.");
      }

      return {
        lectureId: data.lectureId.trim(),
        term: data.term.trim(),
        isCorrect: data.isCorrect,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: existingProgress, error: selectError } =
      await context.supabase
        .from("practice_progress")
        .select("attempts, correct_answers")
        .eq("user_id", context.userId)
        .eq("lecture_id", data.lectureId)
        .eq("term", data.term)
        .maybeSingle();

    if (selectError) {
      console.error("Failed to read practice progress:", selectError.message);
      throw new Error("Could not update your practice progress.");
    }

    const attempts = (existingProgress?.attempts ?? 0) + 1;
    const correctAnswers =
      (existingProgress?.correct_answers ?? 0) +
      (data.isCorrect ? 1 : 0);

    const { error: saveError } = await context.supabase
      .from("practice_progress")
      .upsert(
        {
          user_id: context.userId,
          lecture_id: data.lectureId,
          term: data.term,
          attempts,
          correct_answers: correctAnswers,
          needs_review: !data.isCorrect,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,lecture_id,term",
        },
      );

    if (saveError) {
      console.error("Failed to save practice progress:", saveError.message);
      throw new Error("Could not save your practice progress.");
    }

    return {
      success: true,
      attempts,
      correctAnswers,
      needsReview: !data.isCorrect,
    };
  });

// --------------------------------------------------
// LECTURE CONTENT PRACTICE — saved sessions
// --------------------------------------------------

export const getLecturePracticeSessions = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("lecture_practice_sessions")
      .select(
        "id, course_id, lecture_id, presentation_id, practice_type, questions, answers, total_questions, correct_answers, created_at"
      )
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load lecture practice sessions:", error.message);
      throw new Error("Could not load your lecture practice history.");
    }

    return data ?? [];
  });


export const saveLecturePracticeSession = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      courseId?: string | null;
      lectureId?: string | null;
      presentationId?: string | null;
      practiceType: string;
      questions: Json[];
      answers: Json[];
      totalQuestions: number;
      correctAnswers: number;
    }) => {
      const allowedTypes = [
        "multiple_choice",
        "true_false",
        "short_answer",
        "explain_concept",
        "application",
      ];

      if (!allowedTypes.includes(data.practiceType)) {
        throw new Error("Invalid practice type.");
      }

      if (!Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error("No practice questions to save.");
      }

      if (!Array.isArray(data.answers)) {
        throw new Error("Invalid practice answers.");
      }

      if (
        !Number.isInteger(data.totalQuestions) ||
        data.totalQuestions < 1 ||
        data.totalQuestions !== data.questions.length
      ) {
        throw new Error("Invalid total question count.");
      }

      if (
        !Number.isInteger(data.correctAnswers) ||
        data.correctAnswers < 0 ||
        data.correctAnswers > data.totalQuestions
      ) {
        throw new Error("Invalid correct answer count.");
      }

      const courseId = data.courseId?.trim() || null;
      const lectureId = data.lectureId?.trim() || null;
      const presentationId = data.presentationId?.trim() || null;

      if (lectureId && presentationId) {
        throw new Error(
          "Select either a lecture or a presentation, not both.",
        );
      }

      return {
        courseId,
        lectureId,
        presentationId,
        practiceType: data.practiceType,
        questions: data.questions,
        answers: data.answers,
        totalQuestions: data.totalQuestions,
        correctAnswers: data.correctAnswers,
      };
    },
  )
  .handler(async ({ data, context }) => {
    if (data.courseId) {
      const { data: course, error: courseError } =
        await context.supabase
          .from("courses")
          .select("id")
          .eq("id", data.courseId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (courseError || !course) {
        throw new Error("Selected course was not found.");
      }
    }

    if (data.lectureId) {
      const { data: lecture, error: lectureError } =
        await context.supabase
          .from("lectures")
          .select("id, course_id")
          .eq("id", data.lectureId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (lectureError || !lecture) {
        throw new Error("Selected lecture was not found.");
      }

      if (
        data.courseId &&
        lecture.course_id &&
        lecture.course_id !== data.courseId
      ) {
        throw new Error(
          "The selected lecture does not belong to this course.",
        );
      }
    }

    if (data.presentationId) {
      const { data: presentation, error: presentationError } =
        await context.supabase
          .from("presentations")
          .select("id, course_id")
          .eq("id", data.presentationId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (presentationError || !presentation) {
        throw new Error("Selected presentation was not found.");
      }

      if (
        data.courseId &&
        presentation.course_id &&
        presentation.course_id !== data.courseId
      ) {
        throw new Error(
          "The selected presentation does not belong to this course.",
        );
      }
    }

    const { data: savedSession, error: saveError } =
      await context.supabase
        .from("lecture_practice_sessions")
        .insert({
          user_id: context.userId,
          course_id: data.courseId,
          lecture_id: data.lectureId,
          presentation_id: data.presentationId,
          practice_type: data.practiceType,
          questions: data.questions as Json[],
          answers: data.answers as Json[],
          total_questions: data.totalQuestions,
          correct_answers: data.correctAnswers,
        })
        .select(
          "id, course_id, lecture_id, presentation_id, practice_type, questions, answers, total_questions, correct_answers, created_at",
        )
        .single();

    if (saveError) {
      console.error(
        "Failed to save lecture practice session:",
        saveError.message,
      );
      throw new Error("Could not save your practice results.");
    }

    return {
      success: true,
      session: savedSession,
    };
  });

// --------------------------------------------------
// EXAM PREPARATION — saved exam sessions
// --------------------------------------------------


export const getExamSessions = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("exam_sessions")
      .select(
  "id, course_id, lecture_ids, presentation_ids, topic, difficulty, questions, answers, total_questions, correct_answers, current_correct_answers, created_at",
)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load exam sessions:", error.message);
      throw new Error("Could not load your exam history.");
    }

    return data ?? [];
  });

export const saveExamSession = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      courseId?: string | null;
      lectureIds?: string[];
      presentationIds?: string[];
      topic?: string | null;
      difficulty?: "easy" | "medium" | "hard";
      questions: Json[];
      answers: Json[];
      totalQuestions: number;
      correctAnswers: number;
      clientId?: string;
    }) => {
      const lectureIds = Array.isArray(data.lectureIds)
        ? [
            ...new Set(
              data.lectureIds
                .filter((id) => typeof id === "string" && id.trim())
                .map((id) => id.trim()),
            ),
          ].slice(0, 10)
        : [];

      const presentationIds = Array.isArray(data.presentationIds)
        ? [
            ...new Set(
              data.presentationIds
                .filter((id) => typeof id === "string" && id.trim())
                .map((id) => id.trim()),
            ),
          ].slice(0, 10)
        : [];

      const topic =
        typeof data.topic === "string" ? data.topic.trim().slice(0, 500) : "";

      const difficulty = data.difficulty ?? "medium";

      if (
        lectureIds.length === 0 &&
        presentationIds.length === 0 &&
        !topic
      ) {
        throw new Error("Please select at least one exam source.");
      }

      if (!["easy", "medium", "hard"].includes(difficulty)) {
        throw new Error("Invalid exam difficulty.");
      }

      if (
        !Array.isArray(data.questions) ||
        data.questions.length === 0 ||
        data.questions.length > 50
      ) {
        throw new Error("Invalid exam questions.");
      }

      if (
        !Array.isArray(data.answers) ||
        data.answers.length !== data.questions.length
      ) {
        throw new Error("Please complete the exam before saving.");
      }

      if (
        !Number.isInteger(data.totalQuestions) ||
        data.totalQuestions !== data.questions.length
      ) {
        throw new Error("Invalid exam question count.");
      }

      if (
        !Number.isInteger(data.correctAnswers) ||
        data.correctAnswers < 0 ||
        data.correctAnswers > data.totalQuestions
      ) {
        throw new Error("Invalid exam score.");
      }

      const courseId =
        typeof data.courseId === "string" && data.courseId.trim()
          ? data.courseId.trim()
          : null;

      return {
        courseId,
        lectureIds,
        presentationIds,
        topic: topic || null,
        difficulty,
        questions: data.questions,
        answers: data.answers,
        totalQuestions: data.totalQuestions,
        correctAnswers: data.correctAnswers,
        clientId: isWorkId(data.clientId) ? data.clientId : null,
      };
    },
  )
  .handler(async ({ data, context }) => {
    // Verify selected lectures belong to the current user.
    if (data.lectureIds.length > 0) {
      const { data: lectures, error: lectureError } =
        await context.supabase
          .from("lectures")
          .select("id, course_id")
          .eq("user_id", context.userId)
          .in("id", data.lectureIds);

      if (
        lectureError ||
        !lectures ||
        lectures.length !== data.lectureIds.length
      ) {
        throw new Error("One or more selected lectures were not found.");
      }

      if (
        data.courseId &&
        lectures.some((lecture) => lecture.course_id !== data.courseId)
      ) {
        throw new Error(
          "All selected lectures must belong to the selected course.",
        );
      }
    }

    // Verify selected presentations belong to the current user.
    if (data.presentationIds.length > 0) {
      const { data: presentations, error: presentationError } =
        await context.supabase
          .from("presentations")
          .select("id")
          .eq("user_id", context.userId)
          .in("id", data.presentationIds);

      if (
        presentationError ||
        !presentations ||
        presentations.length !== data.presentationIds.length
      ) {
        throw new Error(
          "One or more selected presentations were not found.",
        );
      }
    }

    // Verify the selected course, if provided.
    if (data.courseId) {
      const { data: course, error: courseError } =
        await context.supabase
          .from("courses")
          .select("id")
          .eq("id", data.courseId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (courseError || !course) {
        throw new Error("Selected course was not found.");
      }
    }

    // Save the completed exam and its source information.
    const { data: session, error: saveError } =
      await context.supabase
        .from("exam_sessions")
        .insert({
          ...(data.clientId ? { id: data.clientId } : {}),
          user_id: context.userId,
          course_id: data.courseId,
          lecture_ids: data.lectureIds,
          presentation_ids: data.presentationIds,
          topic: data.topic,
          difficulty: data.difficulty,
          questions: data.questions as Json[],
          answers: data.answers as Json[],
          total_questions: data.totalQuestions,
correct_answers: data.correctAnswers,
current_correct_answers: data.correctAnswers,
        })
        .select(
  "id, course_id, lecture_ids, presentation_ids, topic, difficulty, total_questions, correct_answers, current_correct_answers, created_at",
)
        .single();

    // The same exam sent twice (a retry after a dropped connection) is already saved: return it.
    if (saveError?.code === "23505" && data.clientId) {
      const { data: existing } = await context.supabase
        .from("exam_sessions")
        .select("id, course_id, lecture_ids, presentation_ids, topic, difficulty, total_questions, correct_answers, current_correct_answers, created_at")
        .eq("id", data.clientId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (existing) return { success: true, session: existing };
    }

    if (saveError) {
      console.error("Failed to save exam session:", saveError.message);
      throw new Error("Could not save your exam results.");
    }

    return {
      success: true,
      session,
    };
  });
export const updateExamSessionReview = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      sessionId: string;
      answers: Json[];
      correctAnswers: number;
    }) => {
      const sessionId =
        typeof data.sessionId === "string"
          ? data.sessionId.trim()
          : "";

      if (!sessionId) {
        throw new Error("Invalid exam session.");
      }

      if (!Array.isArray(data.answers) || data.answers.length === 0) {
        throw new Error("Invalid exam answers.");
      }

      if (
        !Number.isInteger(data.correctAnswers) ||
        data.correctAnswers < 0 ||
        data.correctAnswers > data.answers.length
      ) {
        throw new Error("Invalid exam score.");
      }

      return {
        sessionId,
        answers: data.answers,
        correctAnswers: data.correctAnswers,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: session, error } = await context.supabase
      .from("exam_sessions")
      .update({
  answers: data.answers as Json[],
  current_correct_answers: data.correctAnswers,
})
.eq("id", data.sessionId)
.eq("user_id", context.userId)
.select("id, correct_answers, current_correct_answers")
      .maybeSingle();

    if (error || !session) {
      console.error("Failed to update exam review:", error?.message);
      throw new Error("Could not update your exam results.");
    }

    return {
      success: true,
      session,
    };
  });