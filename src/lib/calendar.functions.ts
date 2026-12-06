
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAuthClientMiddleware } from "@/lib/auth.functions";
import type { TablesUpdate } from "@/integrations/supabase/types";

const eventTypes = [
  "exam",
  "quiz",
  "assignment",
  "presentation",
  "class",
  "other",
] as const;

type EventType = (typeof eventTypes)[number];
type EventSource = "manual" | "ai";
type EventStatus = "pending" | "confirmed";
type RecurrenceType = "none" | "weekly";


function validateDates(startAt?: string | null, endAt?: string | null) {
  if (startAt && !Number.isFinite(new Date(startAt).getTime())) {
    throw new Error("Invalid event start date.");
  }

  if (endAt && !Number.isFinite(new Date(endAt).getTime())) {
    throw new Error("Invalid event end date.");
  }

  if (startAt && endAt && new Date(endAt) < new Date(startAt)) {
    throw new Error("The end time cannot be earlier than the start time.");
  }
}

function validateRecurrence(
  recurrenceType: RecurrenceType,
  recurrenceDays: number[],
) {
  if (
    recurrenceType === "weekly" &&
    (recurrenceDays.length === 0 ||
      recurrenceDays.some(
        (day) => !Number.isInteger(day) || day < 0 || day > 6,
      ))
  ) {
    throw new Error("Select valid days for the weekly schedule.");
  }
}

async function validateCourseAndLecture(
  supabase: any,
  userId: string,
  courseId: string | null,
  lectureId: string | null,
) {
  if (courseId) {
    const { data: course, error } = await supabase
      .from("courses")
      .select("id")
      .eq("id", courseId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !course) {
      throw new Error("The selected course could not be found.");
    }
  }

  if (lectureId) {
    const { data: lecture, error } = await supabase
      .from("lectures")
      .select("id, course_id")
      .eq("id", lectureId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !lecture) {
      throw new Error("The selected lecture could not be found.");
    }

    if (courseId && lecture.course_id !== courseId) {
      throw new Error("The selected lecture does not belong to this course.");
    }
  }
}

export const getCalendarEvents = createServerFn({ method: "GET" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!context) {
      throw new Error("Authentication required.");
    }

    const { data, error } = await context.supabase
      .from("calendar_events")
      .select("*")
      .eq("user_id", context.userId)
      .order("start_at", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(`Could not load calendar events: ${error.message}`);
    }

    return data ?? [];
  });

export const createCalendarEvent = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      title: string;
      description?: string | null;
      eventType: EventType;
      startAt?: string | null;
      endAt?: string | null;
      isAllDay?: boolean;
      timezone?: string;
      courseId?: string | null;
      lectureId?: string | null;
      source?: EventSource;
      status?: EventStatus;
      dateText?: string | null;
      recurrenceType?: RecurrenceType;
      recurrenceDays?: number[];
      recurrenceUntil?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    if (!context) {
      throw new Error("Authentication required.");
    }

    const title = data.title.trim();

    if (!title) {
      throw new Error("Event title is required.");
    }

    if (!eventTypes.includes(data.eventType)) {
      throw new Error("Invalid event type.");
    }

    const source = data.source ?? "manual";
    const status = data.status ?? "confirmed";
    const recurrenceType = data.recurrenceType ?? "none";
    const recurrenceDays = data.recurrenceDays ?? [];

    if (!["manual", "ai"].includes(source)) {
      throw new Error("Invalid event source.");
    }

    if (!["pending", "confirmed"].includes(status)) {
      throw new Error("Invalid event status.");
    }

    if (status === "confirmed" && !data.startAt) {
      throw new Error("A date is required for a confirmed event.");
    }

    validateDates(data.startAt, data.endAt);
    validateRecurrence(recurrenceType, recurrenceDays);

    await validateCourseAndLecture(
      context.supabase,
      context.userId,
      data.courseId ?? null,
      data.lectureId ?? null,
    );

    const { data: event, error } = await context.supabase
      .from("calendar_events")
      .insert({
        user_id: context.userId,
        title,
        description: data.description ?? null,
        event_type: data.eventType,
        start_at: data.startAt ?? null,
        end_at: data.endAt ?? null,
        is_all_day: data.isAllDay ?? false,
        timezone: data.timezone ?? "Asia/Seoul",
        course_id: data.courseId ?? null,
        lecture_id: data.lectureId ?? null,
        source,
        status,
        date_text: data.dateText ?? null,
        recurrence_type: recurrenceType,
        recurrence_days: recurrenceDays,
        recurrence_until: data.recurrenceUntil ?? null,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(`Could not create calendar event: ${error.message}`);
    }

    return event;
  });

export const updateCalendarEvent = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      id: string;
      title?: string;
      description?: string | null;
      eventType?: EventType;
      startAt?: string | null;
      endAt?: string | null;
      isAllDay?: boolean;
      timezone?: string;
      courseId?: string | null;
      lectureId?: string | null;
      dateText?: string | null;
      recurrenceType?: RecurrenceType;
      recurrenceDays?: number[];
      recurrenceUntil?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    if (!context) {
      throw new Error("Authentication required.");
    }

    const { data: existingEvent, error: fetchError } = await context.supabase
      .from("calendar_events")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle();

    if (fetchError || !existingEvent) {
      throw new Error("Calendar event could not be found.");
    }

    const finalStartAt =
      data.startAt !== undefined ? data.startAt : existingEvent.start_at;

    const finalEndAt =
      data.endAt !== undefined ? data.endAt : existingEvent.end_at;

    const finalCourseId =
      data.courseId !== undefined ? data.courseId : existingEvent.course_id;

    const finalLectureId =
      data.lectureId !== undefined ? data.lectureId : existingEvent.lecture_id;

    const finalRecurrenceType: RecurrenceType =
     data.recurrenceType ??
      (existingEvent.recurrence_type as RecurrenceType);

    const finalRecurrenceDays =
      data.recurrenceDays ?? existingEvent.recurrence_days;

    validateDates(finalStartAt, finalEndAt);
    validateRecurrence(finalRecurrenceType, finalRecurrenceDays);

    if (existingEvent.status === "confirmed" && !finalStartAt) {
      throw new Error("A date is required for a confirmed event.");
    }

    if (data.title !== undefined && !data.title.trim()) {
      throw new Error("Event title is required.");
    }

    if (
      data.eventType !== undefined &&
      !eventTypes.includes(data.eventType)
    ) {
      throw new Error("Invalid event type.");
    }

    await validateCourseAndLecture(
      context.supabase,
      context.userId,
      finalCourseId,
      finalLectureId,
    );

    const updates: TablesUpdate<"calendar_events"> = {
      updated_at: new Date().toISOString(),
    };

    if (data.title !== undefined) updates.title = data.title.trim();
    if (data.description !== undefined) updates.description = data.description;
    if (data.eventType !== undefined) updates.event_type = data.eventType;
    if (data.startAt !== undefined) updates.start_at = data.startAt;
    if (data.endAt !== undefined) updates.end_at = data.endAt;
    if (data.isAllDay !== undefined) updates.is_all_day = data.isAllDay;
    if (data.timezone !== undefined) updates.timezone = data.timezone;
    if (data.courseId !== undefined) updates.course_id = data.courseId;
    if (data.lectureId !== undefined) updates.lecture_id = data.lectureId;
    if (data.dateText !== undefined) updates.date_text = data.dateText;
    if (data.recurrenceType !== undefined) {
      updates.recurrence_type = data.recurrenceType;
    }
    if (data.recurrenceDays !== undefined) {
      updates.recurrence_days = data.recurrenceDays;
    }
    if (data.recurrenceUntil !== undefined) {
      updates.recurrence_until = data.recurrenceUntil;
    }

    const { data: event, error } = await context.supabase
      .from("calendar_events")
      .update(updates)
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Could not update calendar event: ${error.message}`);
    }

    return event;
  });

export const confirmCalendarEvent = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator(
    (data: {
      id: string;
      startAt: string;
      endAt?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    if (!context) {
      throw new Error("Authentication required.");
    }

    if (!data.startAt) {
      throw new Error("Please select a date before confirming this event.");
    }

    validateDates(data.startAt, data.endAt);

    const { data: event, error } = await context.supabase
      .from("calendar_events")
      .update({
        start_at: data.startAt,
        end_at: data.endAt ?? null,
        status: "confirmed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .select("*")
      .single();

    if (error) {
      throw new Error(`Could not confirm calendar event: ${error.message}`);
    }

    return event;
  });

export const deleteCalendarEvent = createServerFn({ method: "POST" })
  .middleware([supabaseAuthClientMiddleware, requireSupabaseAuth])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data, context }) => {
    if (!context) {
      throw new Error("Authentication required.");
    }

    const { error } = await context.supabase
      .from("calendar_events")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);

    if (error) {
      throw new Error(`Could not delete calendar event: ${error.message}`);
    }

    return { success: true };
  });
