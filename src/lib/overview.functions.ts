import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import { buildOverview } from "@/lib/overview";

/** Read-only summary of the signed-in student's own records for the Overview screen. */
export const getOverview = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    const db = context.supabase;
    const user = context.userId;
    const [courses, lectures, presentations, progress, practice, exams, assignments, dictionary] = await Promise.all([
      db.from("courses").select("id, name, created_at").eq("user_id", user),
      db.from("lectures").select("id, title, course_id, created_at, duration, academic_terms").eq("user_id", user),
      db.from("presentations").select("id, course_id, lecture_id").eq("user_id", user),
      db.from("practice_progress").select("lecture_id, attempts, correct_answers, needs_review, updated_at").eq("user_id", user),
      db.from("lecture_practice_sessions").select("id, lecture_id, course_id, total_questions, correct_answers, created_at").eq("user_id", user),
      db.from("exam_sessions").select("id, course_id, topic, lecture_ids, total_questions, correct_answers, created_at").eq("user_id", user),
      db.from("decoded_assignments").select("id, title, created_at").eq("user_id", user),
      db.from("dictionary_entries").select("id", { count: "exact", head: true }).eq("user_id", user),
    ]);

    // Lectures and courses are essential; the other groups degrade to empty rather than hiding the whole screen.
    if (courses.error || lectures.error) {
      console.error("Overview load failed:", courses.error?.message ?? lectures.error?.message);
      throw new Error("Could not load your overview. Please try again.");
    }
    for (const result of [presentations, progress, practice, exams, assignments, dictionary]) {
      if (result.error) console.error("Overview partial load failed:", result.error.message);
    }

    return buildOverview({
      courses: courses.data ?? [],
      lectures: (lectures.data ?? []).map((lecture) => ({
        id: lecture.id,
        title: lecture.title,
        course_id: lecture.course_id,
        created_at: lecture.created_at,
        duration: lecture.duration,
        termCount: Array.isArray(lecture.academic_terms) ? lecture.academic_terms.length : 0,
      })),
      presentations: presentations.data ?? [],
      progress: progress.data ?? [],
      practiceSessions: practice.data ?? [],
      examSessions: exams.data ?? [],
      assignments: assignments.data ?? [],
      dictionaryCount: dictionary.count ?? 0,
    });
  });
