import { isShortLimit } from "@/lib/exam-pipeline";
import { isWorkId } from "@/lib/work-drafts";

import { geminiFetchWithKeys, type GeminiKeyPool } from "@/lib/gemini-client.server";
import { loadGeminiKeys } from "@/lib/gemini-keys.server";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import { OfficeParser } from "officeparser";
import { toMarkdown } from "@mdgate/ppt";
import { Json } from "@/integrations/supabase/types";
// ==========================================
// COURSES
// ==========================================

export const getMyCourses = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("courses")
      .select("id, name, color, icon, created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load courses:", error.message);
      throw new Error("Could not load your courses.");
    }

    return data;
  });



  export const getMyCourseById = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { courseId: string }) => {
    const courseId = data.courseId.trim();

    if (!courseId) {
      throw new Error("Invalid course.");
    }

    return { courseId };
  })
  .handler(async ({ data, context }) => {
    const { data: course, error } = await context.supabase
      .from("courses")
      .select("id, name, color, icon, created_at")
      .eq("id", data.courseId)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (error) {
      console.error("Failed to load course:", error.message);
      throw new Error("Could not load this course.");
    }

    if (!course) {
      throw new Error("Course not found.");
    }

    return course;
  });



export const getMyCourseStats = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [lecturesResult, progressResult, sessionsResult] =
      await Promise.all([
        context.supabase
          .from("lectures")
          .select("id, course_id, academic_terms")
          .eq("user_id", context.userId),

        context.supabase
          .from("practice_progress")
          .select("lecture_id, attempts, correct_answers")
          .eq("user_id", context.userId),

        context.supabase
          .from("lecture_practice_sessions")
          .select(
            "course_id, lecture_id, total_questions, correct_answers",
          )
          .eq("user_id", context.userId),
      ]);

    if (
      lecturesResult.error ||
      progressResult.error ||
      sessionsResult.error
    ) {
      console.error("Failed to load course statistics:", {
        lectures: lecturesResult.error?.message,
        progress: progressResult.error?.message,
        sessions: sessionsResult.error?.message,
      });

      throw new Error("Could not load course statistics.");
    }

    const lectures = lecturesResult.data ?? [];
    const progress = progressResult.data ?? [];
    const sessions = sessionsResult.data ?? [];

    const stats = new Map<
      string,
      {
        courseId: string;
        lectureCount: number;
        termCount: number;
        practicedTerms: number;
        termAttempts: number;
        termCorrectAnswers: number;
        practiceSessions: number;
        sessionQuestions: number;
        sessionCorrectAnswers: number;
      }
    >();

    const lectureCourseMap = new Map<string, string>();

    for (const lecture of lectures) {
      if (!lecture.course_id) continue;

      lectureCourseMap.set(lecture.id, lecture.course_id);

      const current = stats.get(lecture.course_id) ?? {
        courseId: lecture.course_id,
        lectureCount: 0,
        termCount: 0,
        practicedTerms: 0,
        termAttempts: 0,
        termCorrectAnswers: 0,
        practiceSessions: 0,
        sessionQuestions: 0,
        sessionCorrectAnswers: 0,
      };

      current.lectureCount += 1;

      current.termCount += Array.isArray(lecture.academic_terms)
        ? lecture.academic_terms.length
        : 0;

      stats.set(lecture.course_id, current);
    }

    for (const item of progress) {
      const courseId = lectureCourseMap.get(item.lecture_id);
      if (!courseId) continue;

      const current = stats.get(courseId);
      if (!current) continue;

      current.practicedTerms += 1;
      current.termAttempts += item.attempts;
      current.termCorrectAnswers += item.correct_answers;
    }

    for (const session of sessions) {
      const courseId =
        session.course_id ??
        (session.lecture_id
          ? lectureCourseMap.get(session.lecture_id)
          : undefined);

      if (!courseId) continue;

      const current = stats.get(courseId);
      if (!current) continue;

      current.practiceSessions += 1;
      current.sessionQuestions += session.total_questions;
      current.sessionCorrectAnswers += session.correct_answers;
    }

    return Array.from(stats.values());
  });

export const createCourse = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      name: string;
      color?: string;
      icon?: string;
    }) => {
      const name = data.name.trim();

      if (!name) {
        throw new Error("Please enter a course name.");
      }

      if (name.length > 80) {
        throw new Error("Course name must be 80 characters or less.");
      }

      return {
        name,
        color: data.color || "lavender",
        icon: data.icon || "book-open",
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: course, error } = await context.supabase
      .from("courses")
      .insert({
        user_id: context.userId,
        name: data.name,
        color: data.color,
        icon: data.icon,
      })
      .select("id, name, color, icon, created_at")
      .single();

    if (error) {
      console.error("Failed to create course:", error.message);
      throw new Error("Could not create this course.");
    }

    return course;
  });

export const updateCourse = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      courseId: string;
      name: string;
      color: string;
      icon: string;
    }) => {
      const name = data.name.trim();

      if (!data.courseId.trim()) {
        throw new Error("Invalid course.");
      }

      if (!name) {
        throw new Error("Please enter a course name.");
      }

      if (name.length > 80) {
        throw new Error("Course name must be 80 characters or less.");
      }

      return {
        courseId: data.courseId.trim(),
        name,
        color: data.color,
        icon: data.icon,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: course, error } = await context.supabase
      .from("courses")
      .update({
        name: data.name,
        color: data.color,
        icon: data.icon,
      })
      .eq("id", data.courseId)
      .eq("user_id", context.userId)
      .select("id, name, color, icon, created_at")
      .maybeSingle();

    if (error) {
      console.error("Failed to update course:", error.message);
      throw new Error("Could not update this course.");
    }

    if (!course) {
      throw new Error("Course not found or you do not have permission to edit it.");
    }

    return course;
  });

export const deleteCourse = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { courseId: string }) => {
    if (!data.courseId.trim()) {
      throw new Error("Invalid course.");
    }

    return { courseId: data.courseId.trim() };
  })
  .handler(async ({ data, context }) => {
    const { data: deletedCourse, error } = await context.supabase
      .from("courses")
      .delete()
      .eq("id", data.courseId)
      .eq("user_id", context.userId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Failed to delete course:", error.message);
      throw new Error("Could not delete this course.");
    }

    if (!deletedCourse) {
      throw new Error("Course not found or you do not have permission to delete it.");
    }

    return {
      success: true,
      message: "Course deleted successfully. Its lectures were kept.",
    };
  });

// ==========================================
// LECTURES
// ==========================================

export const saveLecture = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      title: string;
      lectureLanguage: string;
      duration: number;
      transcript: string;
      academicTerms: {
        term: string;
        translation: string;
        definition: string;
        context: string;
      }[];
      courseId?: string | null;
      clientId?: string;
    }) => {
      if (!data.title.trim()) {
        throw new Error("Please enter a lecture title.");
      }

      if (!data.transcript.trim()) {
        throw new Error("There is no transcript to save.");
      }

      if (!Number.isFinite(data.duration) || data.duration < 0) {
        throw new Error("Invalid lecture duration.");
      }

      return {
        title: data.title.trim(),
        lectureLanguage: data.lectureLanguage,
        duration: Math.floor(data.duration),
        transcript: data.transcript,
        academicTerms: Array.isArray(data.academicTerms)
          ? data.academicTerms
              .filter(
                (item) =>
                  item &&
                  typeof item.term === "string" &&
                  typeof item.translation === "string" &&
                  typeof item.definition === "string" &&
                  typeof item.context === "string",
              )
              .slice(0, 500)
          : [],
        courseId: data.courseId?.trim() || null,
        clientId: isWorkId(data.clientId) ? data.clientId : null,
      };
    },
  )
  .handler(async ({ data, context }) => {
    if (data.courseId) {
      const { data: course, error: courseError } = await context.supabase
        .from("courses")
        .select("id")
        .eq("id", data.courseId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (courseError || !course) {
        throw new Error("Selected course was not found.");
      }
    }

    const { data: lecture, error } = await context.supabase
      .from("lectures")
      .insert({
        ...(data.clientId ? { id: data.clientId } : {}),
        user_id: context.userId,
        title: data.title,
        lecture_language: data.lectureLanguage,
        duration: data.duration,
        transcript: data.transcript,
        academic_terms: data.academicTerms,
        course_id: data.courseId,
      })
      .select("id")
      .single();

    // The same recording sent twice (a retry after a dropped connection) is already saved.
    if (error?.code === "23505" && data.clientId) {
      const { data: existing } = await context.supabase
        .from("lectures")
        .select("id")
        .eq("id", data.clientId)
        .eq("user_id", context.userId)
        .maybeSingle();
      if (existing) return { success: true, lectureId: existing.id, message: "Lecture saved successfully." };
    }

    if (error) {
      console.error("Failed to save lecture:", error.message);

      return {
        success: false,
        message: "Could not save the lecture. Please try again.",
      };
    }

    return {
      success: true,
      lectureId: lecture.id,
      message: "Lecture saved successfully.",
    };
  });

export const getMyLectures = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("lectures")
      .select(
  "id, title, lecture_language, duration, created_at, academic_terms, course_id, presentation_name, presentation_path",
)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load lectures:", error.message);
      throw new Error("Could not load your lectures.");
    }

    return data;
  });


export const getMyCourseLectures = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { courseId: string }) => {
    const courseId = data.courseId.trim();

    if (!courseId) {
      throw new Error("Invalid course.");
    }

    return { courseId };
  })
  .handler(async ({ data, context }) => {
    const { data: lectures, error } = await context.supabase
      .from("lectures")
      .select(
        "id, title, lecture_language, duration, created_at, academic_terms, course_id, presentation_name, presentation_path",
      )
      .eq("user_id", context.userId)
      .eq("course_id", data.courseId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load course lectures:", error.message);
      throw new Error("Could not load course lectures.");
    }

    return lectures ?? [];
  });


export const getMyPresentations = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Bring existing lecture attachments into the new presentations library.
    const { data: legacyLectures, error: legacyError } =
      await context.supabase
        .from("lectures")
        .select(
          "id, presentation_name, presentation_path, presentation_text",
        )
        .eq("user_id", context.userId)
        .not("presentation_path", "is", null);

    if (legacyError) {
      console.error(
        "Failed to load existing lecture presentations:",
        legacyError.message,
      );
      throw new Error("Could not load your presentations.");
    }

    const legacyPresentations = (legacyLectures ?? [])
      .filter(
        (lecture) =>
          Boolean(lecture.presentation_path) &&
          Boolean(lecture.presentation_text?.trim()),
      )
      .map((lecture) => ({
        user_id: context.userId,
        lecture_id: lecture.id,
        file_name:
          lecture.presentation_name ||
          lecture.presentation_path?.split("/").pop() ||
          "Presentation",
        storage_path: lecture.presentation_path!,
        extracted_text: lecture.presentation_text!,
        mime_type: null,
        file_size: null,
      }));

    if (legacyPresentations.length > 0) {
      const { error: migrationError } = await context.supabase
        .from("presentations")
        .upsert(legacyPresentations, {
          onConflict: "storage_path",
          ignoreDuplicates: true,
        });

      if (migrationError) {
        console.error(
          "Failed to migrate existing presentations:",
          migrationError.message,
        );
        throw new Error("Could not update your presentation library.");
      }
    }

    // Load the complete presentation library.
    const { data, error } = await context.supabase
      .from("presentations")
      .select(`
  id,
  lecture_id,
  course_id,
  file_name,
  storage_path,
  extracted_text,
  ai_notes,
  mime_type,
  file_size,
  created_at
`)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Failed to load presentations:", error.message);
      throw new Error("Could not load your presentations.");
    }

    return data ?? [];
  });

export const getMyCoursePresentations = createServerFn({
  method: "GET",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { courseId: string }) => {
    const courseId = data.courseId.trim();

    if (!courseId) {
      throw new Error("Invalid course.");
    }

    return { courseId };
  })
  .handler(async ({ data, context }) => {
    const { data: courseLectures, error: lecturesError } =
      await context.supabase
        .from("lectures")
        .select("id")
        .eq("user_id", context.userId)
        .eq("course_id", data.courseId);

    if (lecturesError) {
      throw new Error("Could not load course lectures.");
    }

    const lectureIds = (courseLectures ?? []).map(
      (lecture) => lecture.id,
    );

    const { data: directPresentations, error: directError } =
      await context.supabase
        .from("presentations")
        .select(
          "id, lecture_id, course_id, file_name, storage_path, extracted_text, mime_type, file_size, created_at",
        )
        .eq("user_id", context.userId)
        .eq("course_id", data.courseId);

    if (directError) {
      throw new Error("Could not load course presentations.");
    }

    let lecturePresentations: typeof directPresentations = [];

    if (lectureIds.length > 0) {
      const { data, error } = await context.supabase
        .from("presentations")
        .select(
          "id, lecture_id, course_id, file_name, storage_path, extracted_text, mime_type, file_size, created_at",
        )
        .eq("user_id", context.userId)
        .in("lecture_id", lectureIds);

      if (error) {
        throw new Error("Could not load course presentations.");
      }

      lecturePresentations = data ?? [];
    }

    const presentations = [
      ...(directPresentations ?? []),
      ...lecturePresentations,
    ];

    return Array.from(
      new Map(presentations.map((item) => [item.id, item])).values(),
    );
  });

export const getPresentationUrl = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { presentationId: string }) => {
    const presentationId = data.presentationId.trim();

    if (!presentationId) {
      throw new Error("Invalid presentation.");
    }

    return { presentationId };
  })
  .handler(async ({ data, context }) => {
    const { data: presentation, error: fetchError } =
      await context.supabase
        .from("presentations")
        .select("storage_path, file_name")
        .eq("id", data.presentationId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (fetchError || !presentation) {
      throw new Error("Presentation not found.");
    }

    const { data: signedFile, error: signedUrlError } =
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .createSignedUrl(presentation.storage_path, 3600);

    if (signedUrlError || !signedFile) {
      throw new Error("Could not open this presentation.");
    }

    return {
      url: signedFile.signedUrl,
      fileName: presentation.file_name,
    };
  });


export const deletePresentation = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { presentationId: string }) => {
    const presentationId = data.presentationId.trim();

    if (!presentationId) {
      throw new Error("Invalid presentation.");
    }

    return { presentationId };
  })
  .handler(async ({ data, context }) => {
    const { data: presentation, error: fetchError } =
      await context.supabase
        .from("presentations")
        .select("id, storage_path")
        .eq("id", data.presentationId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (fetchError || !presentation) {
      throw new Error("Presentation not found.");
    }

    const { error: storageError } =
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .remove([presentation.storage_path]);

    if (storageError) {
      console.error(
        "Failed to delete presentation file:",
        storageError.message,
      );

      throw new Error("Could not delete the presentation file.");
    }

    const { error: deleteError } =
      await context.supabase
        .from("presentations")
        .delete()
        .eq("id", data.presentationId)
        .eq("user_id", context.userId);

    if (deleteError) {
      console.error(
        "Failed to delete presentation record:",
        deleteError.message,
      );

      throw new Error("Could not delete presentation information.");
    }

    return { success: true };
  });


export const getLectureById = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data, context }) => {
    const { data: lecture, error } = await context.supabase
      .from("lectures")
      .select(
  "id, title, lecture_language, duration, created_at, transcript, academic_terms, ai_notes, course_id, presentation_name, presentation_path, presentation_text",
)
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .single();

    if (error) {
      console.error("Failed to load lecture:", error.message);
      throw new Error("Could not load this lecture.");
    }

    return lecture;
  });

export const updateLectureCourse = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      courseId: string | null;
    }) => {
      if (!data.lectureId.trim()) {
        throw new Error("Invalid lecture.");
      }

      return {
        lectureId: data.lectureId.trim(),
        courseId: data.courseId?.trim() || null,
      };
    },
  )
  .handler(async ({ data, context }) => {
    if (data.courseId) {
      const { data: course, error: courseError } = await context.supabase
        .from("courses")
        .select("id")
        .eq("id", data.courseId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (courseError || !course) {
        throw new Error("Selected course was not found.");
      }
    }

    const { data: updatedLecture, error } = await context.supabase
      .from("lectures")
      .update({ course_id: data.courseId })
      .eq("id", data.lectureId)
      .eq("user_id", context.userId)
      .select("id, course_id")
      .maybeSingle();

    if (error) {
      console.error("Failed to move lecture:", error.message);
      throw new Error("Could not move this lecture.");
    }

    if (!updatedLecture) {
      throw new Error("Lecture not found or you do not have permission to edit it.");
    }

    return {
      success: true,
      lecture: updatedLecture,
    };
  });

export const updateLectureAcademicTerms = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      academicTerms: {
        term: string;
        translation: string;
        definition: string;
        context: string;
        known?: boolean;
      }[];
    }) => {
      if (!data.lectureId.trim()) {
        throw new Error("Invalid lecture.");
      }

      if (!Array.isArray(data.academicTerms)) {
        throw new Error("Invalid academic terms.");
      }

      return {
        lectureId: data.lectureId.trim(),
        academicTerms: data.academicTerms
          .filter(
            (item) =>
              item &&
              typeof item.term === "string" &&
              typeof item.translation === "string" &&
              typeof item.definition === "string" &&
              typeof item.context === "string",
          )
          .map((item) => ({
            term: item.term.trim(),
            translation: item.translation,
            definition: item.definition,
            context: item.context,
            known: item.known === true,
          }))
          .slice(0, 500),
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("lectures")
      .update({
        academic_terms: data.academicTerms,
      })
      .eq("id", data.lectureId)
      .eq("user_id", context.userId);

    if (error) {
      console.error("Failed to update academic terms:", error.message);
      throw new Error("Could not update academic terms.");
    }

    return {
      success: true,
    };
  });

export const deleteVocabularyTerms = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      terms: {
        lectureId: string;
        term: string;
        translation: string;
        definition: string;
        context: string;
      }[];
    }) => {
      if (!Array.isArray(data.terms) || data.terms.length === 0) {
        throw new Error("Please select at least one term.");
      }

      if (data.terms.length > 500) {
        throw new Error("You can delete up to 500 terms at a time.");
      }

      const validTerms = data.terms.filter(
        (item) =>
          item &&
          typeof item.lectureId === "string" &&
          item.lectureId.trim() &&
          typeof item.term === "string" &&
          typeof item.translation === "string" &&
          typeof item.definition === "string" &&
          typeof item.context === "string",
      );

      if (validTerms.length !== data.terms.length) {
        throw new Error("Invalid vocabulary selection.");
      }

      return {
        terms: validTerms.map((item) => ({
          lectureId: item.lectureId.trim(),
          term: item.term,
          translation: item.translation,
          definition: item.definition,
          context: item.context,
        })),
      };
    },
  )
  .handler(async ({ data, context }) => {
    const groupedTerms = new Map<
      string,
      typeof data.terms
    >();

    for (const item of data.terms) {
      const existing = groupedTerms.get(item.lectureId) ?? [];
      existing.push(item);
      groupedTerms.set(item.lectureId, existing);
    }

    let deletedCount = 0;

    for (const [lectureId, selectedTerms] of groupedTerms) {
      const { data: lecture, error: fetchError } =
        await context.supabase
          .from("lectures")
          .select("id, academic_terms")
          .eq("id", lectureId)
          .eq("user_id", context.userId)
          .maybeSingle();

      if (fetchError || !lecture) {
        console.error(
          "Failed to load lecture vocabulary:",
          fetchError?.message,
        );
        throw new Error(
          "Could not update vocabulary. Please try again.",
        );
      }

      const currentTerms = Array.isArray(lecture.academic_terms)
  ? lecture.academic_terms
  : [];

      const remainingTerms = [...currentTerms];

      let removedFromLecture = 0;

      for (const selected of selectedTerms) {
        const index = remainingTerms.findIndex(
  (item) =>
    item !== null &&
    typeof item === "object" &&
    !Array.isArray(item) &&
    item["term"] === selected.term &&
item["translation"] === selected.translation &&
item["definition"] === selected.definition &&
item["context"] === selected.context
);

        if (index !== -1) {
          remainingTerms.splice(index, 1);
          removedFromLecture++;
        }
      }

      if (removedFromLecture === 0) {
        continue;
      }

      const { error: updateError } = await context.supabase
        .from("lectures")
        .update({
  academic_terms: remainingTerms as import("@/integrations/supabase/types").Json[],
})
        .eq("id", lectureId)
        .eq("user_id", context.userId);

      if (updateError) {
        console.error(
          "Failed to delete vocabulary terms:",
          updateError.message,
        );
        throw new Error(
          "Could not delete selected vocabulary. Please try again.",
        );
      }

      deletedCount += removedFromLecture;
    }

    return {
      success: true,
      deletedCount,
    };
  });
const PRESENTATION_BUCKET = "lecture-presentations";

export const uploadPresentation = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      storagePath: string;
      fileName: string;
      mimeType?: string | null;
      fileSize?: number | null;
      courseId?: string | null;
    }) => {
      const storagePath = data.storagePath.trim();
      const fileName = data.fileName.trim();
      const extension = fileName.split(".").pop()?.toLowerCase();
      const courseId = data.courseId?.trim() || null;

      if (!storagePath || !fileName) {
        throw new Error("Invalid presentation information.");
      }

      if (!["pdf", "ppt", "pptx"].includes(extension || "")) {
        throw new Error("Only PDF, PPT and PPTX files are supported.");
      }

      if (
        fileName.length > 255 ||
        fileName.includes("/") ||
        fileName.includes("\\")
      ) {
        throw new Error("Invalid presentation filename.");
      }

      if (
        !Number.isInteger(data.fileSize) ||
        !data.fileSize ||
        data.fileSize <= 0 ||
        data.fileSize > MAX_PRESENTATION_SIZE
      ) {
        throw new Error("Presentation must be 20 MB or smaller.");
      }

      return {
        storagePath,
        fileName,
        extension: extension as "pdf" | "ppt" | "pptx",
        mimeType: data.mimeType || null,
        fileSize: data.fileSize,
        courseId,
      };
    },
  )
  .handler(async ({ data, context }) => {
    // Verify that the selected course belongs to the current user.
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

    const expectedPrefix = `${context.userId}/`;

    if (
      !data.storagePath.startsWith(expectedPrefix) ||
      data.storagePath.includes("..")
    ) {
      throw new Error("Invalid presentation storage path.");
    }

    const { data: file, error: downloadError } =
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .download(data.storagePath);

    if (downloadError || !file) {
      throw new Error("Could not download the presentation.");
    }

    if (file.size > MAX_PRESENTATION_SIZE) {
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .remove([data.storagePath]);

      throw new Error("Presentation must be 20 MB or smaller.");
    }

    try {
      const bytes = new Uint8Array(await file.arrayBuffer());

      let extractedText = "";

      if (data.extension === "ppt") {
        extractedText = await toMarkdown(bytes);
      } else if (data.extension === "pdf") {
        try {
          const ast = await OfficeParser.parseOffice(bytes, {
            fileType: "pdf",
          });

          const result = await ast.to("text");
          extractedText = String(result.value ?? "").trim();
        } catch (error) {
          console.warn(
            "PDF text extraction failed; trying Gemini OCR:",
            error,
          );
        }

        if (!extractedText) {
          const geminiKeys = await loadGeminiKeys(context.supabase, context.userId, "Gemini API key not found. Please connect Gemini in Settings to recognize scanned PDFs.");

          extractedText = await extractPdfTextWithGemini(
            bytes,
            geminiKeys,
          );
        }
      } else {
        const ast = await OfficeParser.parseOffice(bytes, {
          fileType: "pptx",
        });

        const result = await ast.to("text");
        extractedText = String(result.value ?? "");
      }

      extractedText = extractedText.trim();

      if (!extractedText) {
        throw new Error(
          "No readable text was found in this presentation.",
        );
      }

      extractedText = extractedText.slice(
        0,
        MAX_PRESENTATION_TEXT_LENGTH,
      );

      const { data: presentation, error: insertError } =
        await context.supabase
          .from("presentations")
          .insert({
            user_id: context.userId,
            lecture_id: null,
            course_id: data.courseId,
            file_name: data.fileName,
            storage_path: data.storagePath,
            extracted_text: extractedText,
            mime_type: data.mimeType,
            file_size: file.size,
          })
          .select(
            "id, lecture_id, course_id, file_name, storage_path, extracted_text, mime_type, file_size, created_at",
          )
          .single();

      if (insertError) {
        console.error(
          "Failed to save presentation:",
          insertError.message,
        );

        throw new Error(
          "Could not save presentation information.",
        );
      }

      return {
        success: true,
        presentation,
        textLength: extractedText.length,
      };
    } catch (error) {
      if (!isShortLimit(error instanceof Error ? error.message : "")) {
        await context.supabase.storage.from(PRESENTATION_BUCKET).remove([data.storagePath]);
      }

      console.error(
        "Presentation upload processing failed:",
        error,
      );

      throw new Error(
        error instanceof Error
          ? error.message
          : "Could not process this presentation.",
      );
    }
  });


const MAX_PRESENTATION_SIZE = 20 * 1024 * 1024;
const MAX_PRESENTATION_TEXT_LENGTH = 120_000;


async function extractPdfTextWithGemini(
  bytes: Uint8Array,
  geminiKeys: GeminiKeyPool,
): Promise<string> {
  const base64 = Buffer.from(bytes).toString("base64");

  const response = await geminiFetchWithKeys(geminiKeys, 
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are an expert OCR assistant.

Extract all readable text from this PDF document.

IMPORTANT:
- The PDF may contain handwritten notes, scanned pages, printed text, diagrams, formulas, and academic material.
- Recognize handwritten text as accurately as possible.
- Preserve the original language. Do not translate.
- Preserve headings, paragraphs, bullet points, numbered lists, and formulas where possible.
- Keep the original meaning and wording.
- If a word is genuinely unreadable, mark it as [unreadable].
- Do not invent missing words or information.
- Do not describe the document or summarize it.
- Return only the extracted text, without introductory comments.`,
              },
              {
                inline_data: {
                  mime_type: "application/pdf",
                  data: base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 8192,
        },
      }),
    },
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Gemini PDF OCR error:", errorText);
    throw new Error("Gemini could not recognize text in this PDF.");
  }

  const result = await response.json();

  const extractedText = result.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text ?? "")
    .join("")
    .trim();

  if (!extractedText) {
    throw new Error("Gemini could not recognize readable text in this PDF.");
  }

  return extractedText;
}

export const deleteLecture = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { lectureId: string }) => {
    if (
      typeof data.lectureId !== "string" ||
      !data.lectureId.trim()
    ) {
      throw new Error("Invalid lecture.");
    }

    return {
      lectureId: data.lectureId.trim(),
    };
  })
  .handler(async ({ data, context }) => {
    // 1. Find the lecture and verify ownership.
    const { data: lecture, error: fetchError } =
      await context.supabase
        .from("lectures")
        .select("id, presentation_path")
        .eq("id", data.lectureId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (fetchError || !lecture) {
      throw new Error(
        "Lecture not found or you do not have permission to delete it.",
      );
    }

    // 2. Remove the presentation from private Storage, if one exists.
    if (lecture.presentation_path) {
      const { error: storageError } =
        await context.supabase.storage
          .from(PRESENTATION_BUCKET)
          .remove([lecture.presentation_path]);

      if (storageError) {
        console.error(
          "Failed to delete lecture presentation:",
          storageError.message,
        );

        throw new Error(
          "Could not delete the presentation file. The lecture was not deleted.",
        );
      }
    }

    // 3. Delete the lecture from the database.
    const { data: deletedLecture, error: deleteError } =
      await context.supabase
        .from("lectures")
        .delete()
        .eq("id", data.lectureId)
        .eq("user_id", context.userId)
        .select("id")
        .maybeSingle();

    if (deleteError || !deletedLecture) {
      console.error(
        "Failed to delete lecture:",
        deleteError?.message,
      );

      throw new Error(
        "The presentation was removed, but the lecture could not be deleted. Please try again.",
      );
    }

    return {
      success: true,
      message: "Lecture and its presentation deleted successfully.",
    };
  });

export const processLecturePresentation = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      lectureId: string;
      storagePath: string;
      fileName: string;
    }) => {
      const lectureId = data.lectureId.trim();
      const storagePath = data.storagePath.trim();
      const fileName = data.fileName.trim();

      if (!lectureId || !storagePath || !fileName) {
        throw new Error("Invalid presentation information.");
      }

      const extension = fileName.split(".").pop()?.toLowerCase();

      if (!["pdf", "ppt", "pptx"].includes(extension || "")) {
        throw new Error("Only PDF, PPT and PPTX files are supported.");
      }

      if (
        fileName.length > 255 ||
        fileName.includes("/") ||
        fileName.includes("\\")
      ) {
        throw new Error("Invalid presentation filename.");
      }

      return { lectureId, storagePath, fileName, extension };
    },
  )
  .handler(async ({ data, context }) => {
    const expectedPrefix = `${context.userId}/${data.lectureId}/`;

    if (!data.storagePath.startsWith(expectedPrefix)) {
      throw new Error("Invalid presentation storage path.");
    }

    const { data: lecture, error: lectureError } =
      await context.supabase
        .from("lectures")
        .select("id, presentation_path")
        .eq("id", data.lectureId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (lectureError || !lecture) {
      throw new Error("Lecture not found.");
    }

    const { data: file, error: downloadError } =
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .download(data.storagePath);

    if (downloadError || !file) {
      throw new Error("Could not download the presentation.");
    }

    if (file.size > MAX_PRESENTATION_SIZE) {
      await context.supabase.storage
        .from(PRESENTATION_BUCKET)
        .remove([data.storagePath]);

      throw new Error("Presentation must be 20 MB or smaller.");
    }

    try {
    const bytes = new Uint8Array(await file.arrayBuffer());
let extractedText = "";

if (data.extension === "ppt") {
  extractedText = await toMarkdown(bytes);
} else if (data.extension === "pdf") {
  try {
    const ast = await OfficeParser.parseOffice(bytes, {
      fileType: "pdf",
    });
    const result = await ast.to("text");
    extractedText = String(result.value ?? "").trim();
  } catch (error) {
    console.warn(
      "PDF text extraction failed; trying Gemini OCR:",
      error,
    );
  }

  if (!extractedText) {
    const geminiKeys = await loadGeminiKeys(context.supabase, context.userId, "Gemini API key not found. Please connect Gemini in Settings to recognize scanned PDFs.");
    extractedText = await extractPdfTextWithGemini(bytes, geminiKeys);
  }
} else {
  const ast = await OfficeParser.parseOffice(bytes, {
    fileType: "pptx",
  });
  const result = await ast.to("text");
  extractedText = String(result.value ?? "");
}

extractedText = extractedText.trim();

if (!extractedText) {
  throw new Error("No readable text was found in this presentation.");
}
      extractedText = extractedText.slice(
        0,
        MAX_PRESENTATION_TEXT_LENGTH,
      );

      const { error: updateError } = await context.supabase
        .from("lectures")
        .update({
          presentation_path: data.storagePath,
          presentation_name: data.fileName,
          presentation_text: extractedText,
        })
        .eq("id", data.lectureId)
        .eq("user_id", context.userId);

      if (updateError) {
        throw new Error("Could not save presentation information.");
      }

      if (
        lecture.presentation_path &&
        lecture.presentation_path !== data.storagePath
      ) {
        const { error: removeOldError } =
          await context.supabase.storage
            .from(PRESENTATION_BUCKET)
            .remove([lecture.presentation_path]);

        if (removeOldError) {
          console.error(
            "Could not remove previous presentation:",
            removeOldError.message,
          );
        }
      }

      return {
        success: true,
        fileName: data.fileName,
        textLength: extractedText.length,
      };
    } catch (error) {
      if (!isShortLimit(error instanceof Error ? error.message : "")) {
        await context.supabase.storage.from(PRESENTATION_BUCKET).remove([data.storagePath]);
      }

      console.error("Presentation processing failed:", error);

      throw new Error(
        error instanceof Error
          ? error.message
          : "Could not process this presentation.",
      );
    }
  });

export const deleteLecturePresentation = createServerFn({
  method: "POST",
})
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { lectureId: string }) => {
    const lectureId = data.lectureId.trim();

    if (!lectureId) {
      throw new Error("Invalid lecture.");
    }

    return { lectureId };
  })
  .handler(async ({ data, context }) => {
    const { data: lecture, error: fetchError } =
      await context.supabase
        .from("lectures")
        .select("presentation_path")
        .eq("id", data.lectureId)
        .eq("user_id", context.userId)
        .maybeSingle();

    if (fetchError || !lecture) {
      throw new Error("Lecture not found.");
    }

    if (lecture.presentation_path) {
      const { error: removeError } =
        await context.supabase.storage
          .from(PRESENTATION_BUCKET)
          .remove([lecture.presentation_path]);

      if (removeError) {
        throw new Error("Could not delete the presentation file.");
      }
    }

    const { error: updateError } = await context.supabase
      .from("lectures")
      .update({
        presentation_path: null,
        presentation_name: null,
        presentation_text: null,
      })
      .eq("id", data.lectureId)
      .eq("user_id", context.userId);

    if (updateError) {
      throw new Error("Could not update lecture information.");
    }

    return { success: true };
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
        "id, course_id, lecture_ids, questions, answers, total_questions, correct_answers, created_at",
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
      lectureIds: string[];
      questions: Json[];
      answers: Json[];
      totalQuestions: number;
      correctAnswers: number;
    }) => {
      if (
        !Array.isArray(data.lectureIds) ||
        data.lectureIds.length === 0 ||
        data.lectureIds.length > 10
      ) {
        throw new Error("Select between 1 and 10 lectures.");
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

      const lectureIds = [
        ...new Set(data.lectureIds.map((id) => id.trim())),
      ];

      if (lectureIds.some((id) => !id)) {
        throw new Error("Invalid lecture selection.");
      }

      return {
        courseId: data.courseId?.trim() || null,
        lectureIds,
        questions: data.questions,
        answers: data.answers,
        totalQuestions: data.totalQuestions,
        correctAnswers: data.correctAnswers,
      };
    },
  )
  .handler(async ({ data, context }) => {
    const { data: lectures, error: lectureError } =
      await context.supabase
        .from("lectures")
        .select("id, course_id")
        .eq("user_id", context.userId)
        .in("id", data.lectureIds);

    if (lectureError || !lectures || lectures.length !== data.lectureIds.length) {
      throw new Error("One or more selected lectures were not found.");
    }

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

      if (
        lectures.some(
          (lecture) =>
            lecture.course_id && lecture.course_id !== data.courseId,
        )
      ) {
        throw new Error("Selected lectures do not belong to this course.");
      }
    }

    const { data: session, error: saveError } =
      await context.supabase
        .from("exam_sessions")
        .insert({
          user_id: context.userId,
          course_id: data.courseId,
          lecture_ids: data.lectureIds,
          questions: data.questions as Json[],
          answers: data.answers as Json[],
          total_questions: data.totalQuestions,
          correct_answers: data.correctAnswers,
        })
        .select(
          "id, course_id, lecture_ids, total_questions, correct_answers, created_at",
        )
        .single();

    if (saveError) {
      console.error("Failed to save exam session:", saveError.message);
      throw new Error("Could not save your exam results.");
    }

    return {
      success: true,
      session,
    };
  });
