
import { continueAfterPause } from "@/lib/ai-pause";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Clock,
  BookOpen,
  Sparkles,
  Check,
  X,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import {
  getMyCourses,
  getMyLectures,
} from "@/lib/lectures.functions";
import {
  getCalendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  confirmCalendarEvent,
} from "@/lib/calendar.functions";
import { extractCalendarEventsFromLecture } from "@/lib/gemini.functions";

type Course = Awaited<ReturnType<typeof getMyCourses>>[number];
type Lecture = Awaited<ReturnType<typeof getMyLectures>>[number];
type CalendarEvent = Awaited<ReturnType<typeof getCalendarEvents>>[number];

type EventType =
  | "exam"
  | "quiz"
  | "assignment"
  | "presentation"
  | "class"
  | "other";

const eventTypeOptions: { value: EventType; label: string }[] = [
  { value: "exam", label: "Exam" },
  { value: "quiz", label: "Quiz" },
  { value: "assignment", label: "Assignment" },
  { value: "presentation", label: "Presentation" },
  { value: "class", label: "Class" },
  { value: "other", label: "Other" },
];

const eventColors: Record<string, string> = {
  exam: "bg-pink-100 text-pink-700",
  quiz: "bg-purple-100 text-purple-700",
  assignment: "bg-orange-100 text-orange-700",
  presentation: "bg-sky-100 text-sky-700",
  class: "bg-emerald-100 text-emerald-700",
  other: "bg-stone-100 text-stone-700",
};

const weekDays = [
  { label: "Mon", value: 1 },
  { label: "Tue", value: 2 },
  { label: "Wed", value: 3 },
  { label: "Thu", value: 4 },
  { label: "Fri", value: 5 },
  { label: "Sat", value: 6 },
  { label: "Sun", value: 0 },
];

const pad = (value: number) => String(value).padStart(2, "0");

function dateKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateFromKey(value: string) {
  const parts = value.split("-").map(Number);
  const today = new Date();

  const year = parts[0] ?? today.getFullYear();
  const month = parts[1] ?? today.getMonth() + 1;
  const day = parts[2] ?? today.getDate();

  return new Date(year, month - 1, day);
}

function toLocalDateTimeValue(date: Date) {
  return `${dateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatTime(value: string | null) {
  if (!value) return "All day";

  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatEventDate(value: string | null) {
  if (!value) return "Date not set";

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function occursOnDate(event: CalendarEvent, date: Date) {
  if (event.status !== "confirmed" || !event.start_at) return false;

  const eventDate = new Date(event.start_at);
  const targetKey = dateKey(date);
  const startKey = dateKey(eventDate);

  if (event.recurrence_type !== "weekly") {
    return startKey === targetKey;
  }

  if (targetKey < startKey) return false;

  if (
    event.recurrence_until &&
    targetKey > event.recurrence_until
  ) {
    return false;
  }

  return event.recurrence_days.includes(date.getDay());
}

export function AcademicCalendar() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [aiMessage, setAiMessage] = useState("");
  const [selectedLectureId, setSelectedLectureId] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [selectedCourse, setSelectedCourse] = useState("all");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState<EventType>("other");
  const [eventDate, setEventDate] = useState(
    toLocalDateTimeValue(new Date()),
  );
  const [isAllDay, setIsAllDay] = useState(false);
  const [courseId, setCourseId] = useState("");
  const [isWeekly, setIsWeekly] = useState(false);
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [recurrenceUntil, setRecurrenceUntil] = useState("");

  const [pendingDates, setPendingDates] = useState<Record<string, string>>(
    {},
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setLoadError("");

      const [eventResults, courseResults, lectureResults] =
        await Promise.all([
          getCalendarEvents(),
          getMyCourses(),
          getMyLectures(),
        ]);

      setEvents(eventResults);
      setCourses(courseResults);
      setLectures(lectureResults);
    } catch (error) {
      console.error("Calendar loading error:", error);
      setLoadError("Could not load your calendar. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const monthLabel = currentMonth.toLocaleDateString("en", {
    month: "long",
    year: "numeric",
  });

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(year, month, 1 - mondayOffset);

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + index);
      return date;
    });
  }, [currentMonth]);

  const confirmedEvents = events.filter(
    (event) => event.status === "confirmed",
  );

  const pendingEvents = events.filter(
    (event) => event.status === "pending",
  );

  const visibleEvents = confirmedEvents.filter((event) => {
    if (selectedCourse !== "all" && event.course_id !== selectedCourse) {
      return false;
    }

    return occursOnDate(event, dateFromKey(selectedDate));
  });

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setEventType("other");
    setEventDate(`${selectedDate}T09:00`);
    setIsAllDay(false);
    setCourseId(selectedCourse === "all" ? "" : selectedCourse);
    setIsWeekly(false);
    setRecurrenceDays([]);
    setRecurrenceUntil("");
    setActionError("");
    setIsFormOpen(false);
  };

  const openForm = () => {
    setTitle("");
    setDescription("");
    setEventType("other");
    setEventDate(`${selectedDate}T09:00`);
    setIsAllDay(false);
    setCourseId(selectedCourse === "all" ? "" : selectedCourse);
    setIsWeekly(false);
    setRecurrenceDays([]);
    setRecurrenceUntil("");
    setActionError("");
    setIsFormOpen(true);
  };

  const toggleWeekDay = (day: number) => {
    setRecurrenceDays((previous) =>
      previous.includes(day)
        ? previous.filter((item) => item !== day)
        : [...previous, day],
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!title.trim()) {
      setActionError("Please enter an event title.");
      return;
    }

    if (!eventDate) {
      setActionError("Please select a date and time.");
      return;
    }

    if (isWeekly && recurrenceDays.length === 0) {
      setActionError("Please select at least one weekday.");
      return;
    }

    try {
      setIsSaving(true);
      setActionError("");

      await createCalendarEvent({
        data: {
          title: title.trim(),
          description: description.trim() || null,
          eventType,
          startAt: new Date(eventDate).toISOString(),
          isAllDay,
          timezone: "Asia/Seoul",
          courseId: courseId || null,
          source: "manual",
          status: "confirmed",
          recurrenceType: isWeekly ? "weekly" : "none",
          recurrenceDays: isWeekly ? recurrenceDays : [],
          recurrenceUntil:
            isWeekly && recurrenceUntil ? recurrenceUntil : null,
        },
      });

      resetForm();
      await loadData();
    } catch (error) {
      console.error("Create calendar event error:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not create this event.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (event: CalendarEvent) => {
    if (!window.confirm(`Delete "${event.title}"?`)) return;

    try {
      setDeletingId(event.id);

      await deleteCalendarEvent({
        data: { id: event.id },
      });

      setEvents((previous) =>
        previous.filter((item) => item.id !== event.id),
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Could not delete event.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirm = async (event: CalendarEvent) => {
  const dateValue =
    pendingDates[event.id] ||
    (event.start_at
      ? toLocalDateTimeValue(new Date(event.start_at))
      : "");

  if (!dateValue) {
    setActionError("Choose a date before confirming this event.");
    return;
  }

  try {
    setActionError("");

    const confirmed = await confirmCalendarEvent({
      data: {
        id: event.id,
        startAt: new Date(dateValue).toISOString(),
      },
    });

    setEvents((previous) =>
      previous.map((item) =>
        item.id === event.id ? confirmed : item,
      ),
    );
  } catch (error) {
    console.error("Confirm calendar event error:", error);
    setActionError(
      error instanceof Error
        ? error.message
        : "Could not confirm this suggestion.",
    );
  }
};
  const handleAnalyzeLecture = async () => {
    if (!selectedLectureId) {
      setActionError("Please select a lecture to analyze.");
      return;
    }

    try {
      setIsAnalyzing(true);
      setActionError("");
      setAiMessage("");

      const result = await continueAfterPause(() => extractCalendarEventsFromLecture({
        data: {
          lectureId: selectedLectureId,
        },
      }), { label: "The date search" });

      setAiMessage(result.message);
      await loadData();
    } catch (error) {
      console.error("AI calendar analysis error:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "Gemini could not analyze this lecture.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const changeMonth = (amount: number) => {
    setCurrentMonth(
      (previous) =>
        new Date(
          previous.getFullYear(),
          previous.getMonth() + amount,
          1,
        ),
    );
  };

  return (
    <Shell title="Academic Calendar">
      <div className="page-heading">
        <div>
          <h1>Academic Calendar</h1>
          <p className="sub">
            Keep track of classes, exams, assignments and important dates.
          </p>
        </div>

        <Button onClick={openForm}>
          <Plus size={17} />
          Add Event
        </Button>
      </div>

      {actionError && (
        <p className="text-sm text-destructive mt-3 mb-3" role="alert">
          {actionError}
        </p>
      )}

      {isFormOpen && (
        <section className="panel mb-6">
          <div className="flex items-center justify-between gap-3 mb-5">
            <div>
              <h2>Create Event</h2>
              <p className="sub text-sm mt-1">
                Add an important date to your academic calendar.
              </p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={resetForm}
              aria-label="Close form"
            >
              <X size={18} />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="field">
              <label htmlFor="event-title">Event title</label>
              <input
                id="event-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Business Statistics Midterm"
                maxLength={120}
                autoFocus
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="event-type">Event type</label>
                <select
                  id="event-type"
                  value={eventType}
                  onChange={(event) =>
                    setEventType(event.target.value as EventType)
                  }
                >
                  {eventTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="event-course">Course</label>
                <select
                  id="event-course"
                  value={courseId}
                  onChange={(event) => setCourseId(event.target.value)}
                >
                  <option value="">No course</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="event-date">Date and time</label>
              <input
                id="event-date"
                type="datetime-local"
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isAllDay}
                onChange={(event) => setIsAllDay(event.target.checked)}
              />
              All-day event
            </label>

            <div className="field">
              <label htmlFor="event-description">
                Description (optional)
              </label>
              <textarea
                id="event-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Add notes or details..."
                rows={3}
              />
            </div>

            <div className="rounded-2xl bg-purple-50/70 p-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={isWeekly}
                  onChange={(event) => {
                    setIsWeekly(event.target.checked);
                    setRecurrenceDays([]);
                  }}
                />
                Repeat every week
              </label>

              {isWeekly && (
                <div className="mt-4 space-y-3">
                  <p className="text-sm sub">Choose weekdays</p>

                  <div className="flex flex-wrap gap-2">
                    {weekDays.map((day) => (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() => toggleWeekDay(day.value)}
                        className={`rounded-xl px-3 py-2 text-sm border ${
                          recurrenceDays.includes(day.value)
                            ? "bg-purple-200 border-purple-300 text-purple-800"
                            : "bg-card border-purple-100 text-stone-600"
                        }`}
                      >
                        {day.label}
                      </button>
                    ))}
                  </div>

                  <div className="field">
                    <label htmlFor="recurrence-until">
                      Repeat until (optional)
                    </label>
                    <input
                      id="recurrence-until"
                      type="date"
                      value={recurrenceUntil}
                      min={eventDate.slice(0, 10)}
                      onChange={(event) =>
                        setRecurrenceUntil(event.target.value)
                      }
                    />
                  </div>
                </div>
              )}
            </div>

            {actionError && (
              <p className="text-sm text-destructive" role="alert">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Event"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={resetForm}
                disabled={isSaving}
              >
                Cancel
              </Button>
            </div>
          </form>
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <section className="panel">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => changeMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft size={18} />
              </Button>

              <h2 className="min-w-36 text-center">{monthLabel}</h2>

              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => changeMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight size={18} />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const today = new Date();
                setCurrentMonth(
                  new Date(today.getFullYear(), today.getMonth(), 1),
                );
                setSelectedDate(dateKey(today));
              }}
            >
              Today
            </Button>
          </div>

          <div className="field mb-4">
            <label htmlFor="calendar-course-filter">Filter by course</label>
            <select
              id="calendar-course-filter"
              value={selectedCourse}
              onChange={(event) => setSelectedCourse(event.target.value)}
            >
              <option value="all">All courses</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((day) => (
              <div
                key={day.value}
                className="text-center text-xs font-medium sub py-2"
              >
                {day.label}
              </div>
            ))}

            {calendarDays.map((date) => {
              const key = dateKey(date);
              const isCurrentMonth =
                date.getMonth() === currentMonth.getMonth();
              const isSelected = key === selectedDate;
              const isToday = key === dateKey(new Date());

              const dayEvents = confirmedEvents.filter((event) => {
                if (
                  selectedCourse !== "all" &&
                  event.course_id !== selectedCourse
                ) {
                  return false;
                }

                return occursOnDate(event, date);
              });

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedDate(key)}
                  className={`min-h-[76px] sm:min-h-24 rounded-xl border p-1 text-left transition-colors ${
                    isSelected
                      ? "border-purple-400 bg-purple-50"
                      : "border-transparent hover:bg-muted/60"
                  } ${!isCurrentMonth ? "opacity-35" : ""}`}
                >
                  <span
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs ${
                      isToday
                        ? "bg-primary text-primary-foreground"
                        : isSelected
                          ? "bg-purple-100 text-purple-800"
                          : ""
                    }`}
                  >
                    {date.getDate()}
                  </span>

                  <div className="mt-1 space-y-1">
                    {dayEvents.slice(0, 2).map((event) => (
                      <span
                        key={event.id}
                        className={`block truncate rounded px-1 py-0.5 text-[9px] sm:text-[10px] ${
                          eventColors[event.event_type] ??
                          eventColors["other"] ??
                          "bg-stone-100 text-stone-700"
                        }`}
                      >
                        {event.title}
                      </span>
                    ))}

                    {dayEvents.length > 2 && (
                      <span className="block text-[9px] sub px-1">
                        +{dayEvents.length - 2} more
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-3 mt-5 pt-4 border-t border-border">
            {eventTypeOptions.map((option) => {
              const dotClass =
                (
                  eventColors[option.value] ??
                  "bg-stone-100 text-stone-700"
                ).split(" ")[0] ?? "bg-stone-100";

              return (
                <span
                  key={option.value}
                  className="flex items-center gap-1.5"
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${dotClass}`}
                  />
                  <span className="text-xs sub">{option.label}</span>
                </span>
              );
            })}
          </div>
        </section>

        <section className="space-y-5">
          <div className="panel">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h2>Daily Schedule</h2>
                <p className="sub text-sm mt-1">
                  {dateFromKey(selectedDate).toLocaleDateString("en", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>

              <Button
                size="icon"
                variant="outline"
                onClick={openForm}
                aria-label="Add event on selected date"
              >
                <Plus size={18} />
              </Button>
            </div>

            {isLoading ? (
              <p className="sub text-sm">Loading events...</p>
            ) : loadError ? (
              <p className="text-sm text-destructive">{loadError}</p>
            ) : visibleEvents.length === 0 ? (
              <div className="text-center py-8">
                <CalendarDays
                  className="mx-auto mb-3 text-purple-300"
                  size={30}
                />
                <p className="font-medium text-sm">Nothing scheduled</p>
                <p className="sub text-xs mt-1">
                  Your day is clear. Add an event when you need one.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-4"
                  onClick={openForm}
                >
                  <Plus size={15} />
                  Add Event
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleEvents
                  .sort((a, b) => {
                    if (!a.start_at || !b.start_at) return 0;
                    return (
                      new Date(a.start_at).getTime() -
                      new Date(b.start_at).getTime()
                    );
                  })
                  .map((event) => {
                    const course = courses.find(
                      (item) => item.id === event.course_id,
                    );

                    return (
                      <article
                        key={event.id}
                        className="rounded-xl border border-border p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span
                              className={`inline-block rounded-lg px-2 py-1 text-[10px] font-medium ${
                                eventColors[event.event_type] ??
                                eventColors["other"] ??
                                "bg-stone-100 text-stone-700"
                              }`}
                            >
                              {event.event_type}
                            </span>

                            <h3 className="font-medium text-sm mt-2 break-words">
                              {event.title}
                            </h3>
                          </div>

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={deletingId === event.id}
                            onClick={() => void handleDelete(event)}
                            aria-label={`Delete ${event.title}`}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>

                        <div className="flex items-center gap-2 text-xs sub mt-3">
                          <Clock size={13} />
                          {event.is_all_day
                            ? "All day"
                            : formatTime(event.start_at)}
                        </div>

                        {course && (
                          <div className="flex items-center gap-2 text-xs sub mt-2">
                            <BookOpen size={13} />
                            {course.name}
                          </div>
                        )}

                        {event.recurrence_type === "weekly" && (
                          <p className="text-xs sub mt-2">
                            Repeats weekly
                          </p>
                        )}

                        {event.description && (
                          <p className="text-xs sub mt-3 whitespace-pre-wrap">
                            {event.description}
                          </p>
                        )}
                      </article>
                    );
                  })}
              </div>
            )}
          </div>

          <div className="panel">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles size={18} className="text-purple-500" />
              <h2>AI Suggestions</h2>

              {pendingEvents.length > 0 && (
                <span className="ml-auto rounded-full bg-purple-100 text-purple-700 px-2 py-1 text-xs">
                  {pendingEvents.length}
                </span>
              )}
            </div>

            <p className="sub text-sm mb-4">
              Let Gemini find exams, assignments, presentations and other
              important dates in your lecture transcripts.
            </p>

            <div className="space-y-3 mb-4">
              <div className="field">
                <label htmlFor="ai-lecture-select">
                  Choose a lecture to analyze
                </label>
                <select
                  id="ai-lecture-select"
                  value={selectedLectureId}
                  onChange={(event) =>
                    setSelectedLectureId(event.target.value)
                  }
                  disabled={isAnalyzing || lectures.length === 0}
                >
                  <option value="">Select a lecture...</option>
                  {lectures.map((lecture) => (
                    <option key={lecture.id} value={lecture.id}>
                      {lecture.title}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                type="button"
                className="w-full"
                onClick={() => void handleAnalyzeLecture()}
                disabled={!selectedLectureId || isAnalyzing}
              >
                {isAnalyzing ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    Analyzing lecture...
                  </>
                ) : (
                  <>
                    <Sparkles size={16} />
                    Find dates with AI
                  </>
                )}
              </Button>

              {lectures.length === 0 && (
                <p className="text-xs sub">
                  Save a lecture with a transcript first to use AI event
                  detection.
                </p>
              )}

              {aiMessage && (
                <p className="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-3">
                  {aiMessage}
                </p>
              )}
            </div>

            <div className="border-t border-border pt-4">
              <div className="flex items-center gap-2 mb-3">
                <h3 className="font-medium text-sm">Review suggestions</h3>
                {pendingEvents.length > 0 && (
                  <span className="rounded-full bg-purple-100 text-purple-700 px-2 py-0.5 text-xs">
                    {pendingEvents.length}
                  </span>
                )}
              </div>

              {pendingEvents.length === 0 ? (
                <p className="text-sm sub py-3">
                  No suggestions yet. AI-detected deadlines will appear here
                  for your approval.
                </p>
              ) : (
                <div className="space-y-4">
                  {pendingEvents.map((event) => (
                    <article
                      key={event.id}
                      className="rounded-xl border border-purple-100 bg-purple-50/50 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className={`inline-block rounded-lg px-2 py-1 text-[10px] font-medium ${
                              eventColors[event.event_type] ??
                              eventColors["other"] ??
                              "bg-stone-100 text-stone-700"
                            }`}
                          >
                            {event.event_type}
                          </span>

                          <h3 className="font-medium text-sm mt-2">
                            {event.title}
                          </h3>
                        </div>

                        <span className="text-[10px] text-purple-600">
                          AI
                        </span>
                      </div>

                      {event.description && (
                        <p className="text-xs sub mt-2">
                          {event.description}
                        </p>
                      )}

                      {event.date_text && (
                        <p className="text-xs sub mt-2">
                          Detected date: {event.date_text}
                        </p>
                      )}

                      <p className="text-xs sub mt-2">
                        {formatEventDate(event.start_at)}
                      </p>

                      <div className="field mt-3">
                        <label htmlFor={`suggestion-date-${event.id}`}>
                          Confirm date and time
                        </label>
                        <input
                          id={`suggestion-date-${event.id}`}
                          type="datetime-local"
                          value={
  pendingDates[event.id] ??
  (event.start_at
    ? toLocalDateTimeValue(new Date(event.start_at))
    : "")
}
                          onChange={(change) =>
                            setPendingDates((previous) => ({
                              ...previous,
                              [event.id]: change.target.value,
                            }))
                          }
                        />
                      </div>

                      <div className="flex gap-2 mt-3">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleConfirm(event)}
                        >
                          <Check size={14} />
                          Confirm
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={deletingId === event.id}
                          onClick={() => void handleDelete(event)}
                        >
                          <X size={14} />
                          Dismiss
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </Shell>
  );
}
