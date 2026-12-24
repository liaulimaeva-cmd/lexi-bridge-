import { continueAfterPause } from "@/lib/ai-pause";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { SaveStatus } from "./states";
import { ConfirmDialog, LeaveGuard } from "./leave-guard";
import { useAutosave } from "@/hooks/use-autosave";
import { clearDraft, isWorkId, lectureDraftKey, lectureDraftSchema, newWorkId, readDraft, retrySave, type LectureDraft } from "@/lib/work-drafts";
import type { ChangeEvent } from "react";
import {
  Mic,
  RefreshCw,
  BookOpen,
  Clock,
  ArrowRight,
  Search,
  ArrowLeft,
  Sparkles,
  Circle,
  Square,
  Trash2,
  FileUp,
  FileText,
  FileCheck,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import { useLexiPage } from "./ask-lexi";
import {
  NativeLanguageSelect,
  useLanguagePreference,
} from "./language-preferences";
import { getDeepgramTemporaryToken } from "@/lib/deepgram.functions";
import { DeepgramClient } from "@deepgram/sdk";
import {
  saveLecture,
  getMyLectures,
  getMyCourses,
  getMyCourseStats,
  getLectureById,
  updateLectureAcademicTerms,
  deleteLecture,
  updateLectureCourse,
  processLecturePresentation,
  deleteLecturePresentation,
  getMyPresentations,
  getPresentationUrl,
  uploadPresentation,
  deletePresentation,
} from "@/lib/lectures.functions";
import {
  analyzeLectureTerms,
  analyzeSelectedAcademicTerm,
} from "@/lib/gemini.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  appendTranscriptSegment,
  connectionNeedsReconnect,
  takePendingTranscript,
} from "@/lib/live-lecture";

type AcademicTerm = {
  term: string;
  translation: string;
  definition: string;
  context: string;
};

type HighlightedSegment = {
  text: string;
  termIndex: number | null;
};

function getHighlightedSegments(
  text: string,
  terms: AcademicTerm[],
): HighlightedSegment[] {
  if (!text || !terms.length) {
    return [{ text, termIndex: null }];
  }

  const matches = terms
    .map((item, index) => ({
      term: item.term.trim(),
      termIndex: index,
    }))
    .filter((item) => item.term.length > 0)
    .sort((a, b) => b.term.length - a.term.length);

  if (!matches.length) {
    return [{ text, termIndex: null }];
  }

  const escapedTerms = matches.map(({ term }) =>
    term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );

  const regex = new RegExp(`(${escapedTerms.join("|")})`, "gi");

  return text
    .split(regex)
    .filter(Boolean)
    .map((segment: string): HighlightedSegment => {
      const match = matches.find(
        (item) => item.term.toLowerCase() === segment.toLowerCase(),
      );

      return {
        text: segment,
        termIndex: match ? match.termIndex : null,
      };
    });
}

// ------------------------------------------------------
// MY LECTURES
// ------------------------------------------------------

export function MyLectures() {
  const [search, setSearch] = useState("");
  const [lang, setLang] = useState("All languages");

  const [myLectures, setMyLectures] = useState<
    Awaited<ReturnType<typeof getMyLectures>>
  >([]);

  const [courses, setCourses] = useState<
    Awaited<ReturnType<typeof getMyCourses>>
  >([]);

  const [courseStats, setCourseStats] = useState<
    Awaited<ReturnType<typeof getMyCourseStats>>
  >([]);
const [presentations, setPresentations] = useState<
  Awaited<ReturnType<typeof getMyPresentations>>
>([]);
const [isUploadingCoursePresentation, setIsUploadingCoursePresentation] =
  useState(false);
const [presentationUploadError, setPresentationUploadError] = useState("");
const coursePresentationInputRef = useRef<HTMLInputElement>(null);
  const [courseFilter, setCourseFilter] = useState("all");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [deletingLectureId, setDeletingLectureId] = useState<string | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState("");
  const [updatingCourseLectureId, setUpdatingCourseLectureId] = useState<
    string | null
  >(null);

  const loadCourseStats = async () => {
    const result = await getMyCourseStats();
    setCourseStats(result);
  };

  useEffect(() => {
    let isMounted = true;

    const loadLectures = async () => {
      try {
        setIsLoading(true);
        setLoadError("");

       const [
  lecturesResult,
  coursesResult,
  statsResult,
  presentationsResult,
] = await Promise.all([
  getMyLectures(),
  getMyCourses(),
  getMyCourseStats(),
  getMyPresentations(),
]);

        if (!isMounted) return;

        setMyLectures(lecturesResult);
        setCourses(coursesResult);
        setCourseStats(statsResult);
        setPresentations(presentationsResult);
      } catch (error) {
        console.error("Load lectures error:", error);

        if (isMounted) {
          setLoadError(
            "Could not load your lectures. Please try again.",
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadLectures();

    return () => {
      isMounted = false;
    };
  }, []);

const handleCoursePresentationUpload = async (
  event: ChangeEvent<HTMLInputElement>,
) => {
  const files = Array.from(event.target.files ?? []);
  event.target.value = "";

  if (
    files.length === 0 ||
    !courseFilter ||
    courseFilter === "all" ||
    courseFilter === "uncategorized"
  ) {
    return;
  }

  setPresentationUploadError("");

  const validFiles: File[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const extension = file.name.split(".").pop()?.toLowerCase();

    if (!extension || !["pdf", "ppt", "pptx"].includes(extension)) {
      errors.push(`${file.name}: unsupported file format.`);
      continue;
    }

    if (file.size > 20 * 1024 * 1024) {
      errors.push(`${file.name}: file exceeds 20 MB.`);
      continue;
    }

    validFiles.push(file);
  }

  if (validFiles.length === 0) {
    setPresentationUploadError(errors.join("\n"));
    return;
  }

  try {
    setIsUploadingCoursePresentation(true);

    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      throw new Error("Please sign in again before uploading.");
    }

    const mimeTypes: Record<string, string> = {
      pdf: "application/pdf",
      ppt: "application/vnd.ms-powerpoint",
      pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    };

    let successfulUploads = 0;

    for (const file of validFiles) {
      try {
        const extension = file.name.split(".").pop()?.toLowerCase();

        if (!extension) continue;

        const safeFileName = file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_",
        );

        const newPath = () => `${authData.user.id}/${courseFilter}/${crypto.randomUUID()}-${safeFileName}`;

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
            courseId: courseFilter,
          },
        });
}, { label: `Reading ${file.name}` });

        successfulUploads++;
      } catch (error) {
        console.error(`Presentation upload failed: ${file.name}`, error);

        errors.push(
          `${file.name}: ${
            error instanceof Error
              ? error.message
              : "Could not upload this file."
          }`,
        );
      }
    }

    if (successfulUploads > 0) {
      const updatedPresentations = await getMyPresentations();
      setPresentations(updatedPresentations);
    }

    if (errors.length > 0) {
      setPresentationUploadError(
        `Uploaded ${successfulUploads} of ${files.length} file(s).\n${errors.join("\n")}`,
      );
    }
  } catch (error) {
    console.error("Course presentation upload failed:", error);

    setPresentationUploadError(
      error instanceof Error
        ? error.message
        : "Could not upload the presentations.",
    );
  } finally {
    setIsUploadingCoursePresentation(false);
  }
};

const handleOpenPresentation = async (presentationId: string) => {
  const newTab = window.open("about:blank", "_blank");

  if (!newTab) {
    setPresentationUploadError(
      "Please allow pop-ups to open presentations.",
    );
    return;
  }

  try {
    const result = await getPresentationUrl({
      data: { presentationId },
    });

    newTab.location.href = result.url;
  } catch (error) {
    newTab.close();

    setPresentationUploadError(
      error instanceof Error
        ? error.message
        : "Could not open the presentation.",
    );
  }
};

  const handleChangeCourse = async (
    lectureId: string,
    newCourseId: string,
  ) => {
    try {
      setUpdatingCourseLectureId(lectureId);
      setDeleteError("");

      await updateLectureCourse({
        data: {
          lectureId,
          courseId: newCourseId || null,
        },
      });

      setMyLectures((previous) =>
        previous.map((lecture) =>
          lecture.id === lectureId
            ? { ...lecture, course_id: newCourseId || null }
            : lecture,
        ),
      );

      await loadCourseStats();
    } catch (error) {
      console.error("Update lecture course error:", error);

      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not update the lecture course.",
      );
    } finally {
      setUpdatingCourseLectureId(null);
    }
  };

  const handleDeleteLecture = async (
    lectureId: string,
    title: string,
  ) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${title}"?\n\nThis will permanently delete the lecture, its presentation, and its practice progress.`,
    );

    if (!confirmed) return;

    try {
      setDeletingLectureId(lectureId);
      setDeleteError("");

      await deleteLecture({
        data: { lectureId },
      });

      setMyLectures((previous) =>
        previous.filter((lecture) => lecture.id !== lectureId),
      );

      await loadCourseStats();
    } catch (error) {
      console.error("Delete lecture error:", error);

      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not delete this lecture. Please try again.",
      );
    } finally {
      setDeletingLectureId(null);
    }
  };

  const filtered = myLectures.filter((lecture) => {
    const matchesSearch = lecture.title
      .toLowerCase()
      .includes(search.toLowerCase());

    const matchesLanguage =
      lang === "All languages" ||
      lecture.lecture_language === lang;

    const matchesCourse =
      courseFilter === "all" ||
      (courseFilter === "uncategorized"
        ? !lecture.course_id
        : lecture.course_id === courseFilter);

    return matchesSearch && matchesLanguage && matchesCourse;
  });

  const getCourseStats = (courseId: string) => {
    return (
      courseStats.find((item) => item.courseId === courseId) ?? {
        courseId,
        lectureCount: 0,
        termCount: 0,
        practicedTerms: 0,
        termAttempts: 0,
        termCorrectAnswers: 0,
        practiceSessions: 0,
        sessionQuestions: 0,
        sessionCorrectAnswers: 0,
      }
    );
  };

  const uncategorizedLectures = myLectures.filter(
    (lecture) => !lecture.course_id,
  );

  const uncategorizedTermCount = uncategorizedLectures.reduce(
    (total, lecture) =>
      total +
      (Array.isArray(lecture.academic_terms)
        ? lecture.academic_terms.length
        : 0),
    0,
  );

  const isNoCourseSelected = courseFilter === "uncategorized";

  const courseColorClasses: Record<
    string,
    {
      background: string;
      icon: string;
      border: string;
    }
  > = {
    lavender: {
      background: "bg-tint-2-soft",
      icon: "bg-tint-2-mid text-tint-2-fg",
      border: "border-tint-2-mid",
    },
    pink: {
      background: "bg-tint-1-soft",
      icon: "bg-tint-1-mid text-tint-1-fg",
      border: "border-tint-1-mid",
    },
    peach: {
      background: "bg-tint-3-soft",
      icon: "bg-tint-3-mid text-tint-3-fg",
      border: "border-tint-3-mid",
    },
    blue: {
      background: "bg-tint-5-soft",
      icon: "bg-tint-5-mid text-tint-5-fg",
      border: "border-tint-5-mid",
    },
    green: {
      background: "bg-tint-4-soft",
      icon: "bg-tint-4-mid text-tint-4-fg",
      border: "border-tint-4-mid",
    },
    yellow: {
      background: "bg-tint-6-soft",
      icon: "bg-tint-6-mid text-tint-6-fg",
      border: "border-tint-6-mid",
    },
  };

  const getCourseColor = (color: string) => {
    const normalizedColor = color.toLowerCase();

    return (
      courseColorClasses[normalizedColor] ??
      courseColorClasses["lavender"]!
    );
  };

  const noCourseColors = {
    background: "bg-muted",
    icon: "bg-secondary text-muted-foreground",
    border: "border-border",
  };

  return (
    <Shell title="My Lectures">
      <div className="page-heading">
        <div>
          <h1>My Lectures</h1>
          <p className="sub">
            Your classroom, collected. Pick up where you left off.
          </p>
        </div>

        <Button asChild>
          <Link to="/live-lecture">
            <Mic />
            Start New Lecture
          </Link>
        </Button>
      </div>

      {isLoading ? (
        <p className="panel text-center mt-8">
          Loading your courses and lectures...
        </p>
      ) : loadError ? (
        <p className="panel text-center text-destructive mt-8">
          {loadError}
        </p>
      ) : (
        <>
          <section className="mt-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Your Courses</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  An overview of your subjects and learning progress.
                </p>
              </div>

              <span className="text-xs text-muted-foreground">
                {courses.length}{" "}
                {courses.length === 1 ? "course" : "courses"}
              </span>
            </div>

            {courses.length === 0 &&
            uncategorizedLectures.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-8 text-center">
                <BookOpen
                  className="mx-auto mb-3 text-muted-foreground"
                  size={28}
                />
                <h3 className="font-medium">No courses yet</h3>
                <p className="text-sm text-muted-foreground mt-2">
                  Start saving lectures to build your study library.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {courses.map((course) => {
                  const stats = getCourseStats(course.id);
                  const colors = getCourseColor(course.color);
                  const isSelected = courseFilter === course.id;

                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() =>
                        setCourseFilter(isSelected ? "all" : course.id)
                      }
                      aria-pressed={isSelected}
                      className={`rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${colors.background} ${colors.border} ${
                        isSelected
                          ? "ring-2 ring-primary ring-offset-2"
                          : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-xl ${colors.icon}`}
                        >
                          <BookOpen size={20} />
                        </div>

                        {isSelected && (
                          <span className="rounded-full bg-card/80 px-2.5 py-1 text-xs font-medium text-primary">
                            Selected
                          </span>
                        )}
                      </div>

                      <h3 className="mt-4 font-semibold text-base text-foreground">
                        {course.name}
                      </h3>

                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-card/70 p-3">
                          <p className="text-xl font-semibold text-foreground">
                            {stats.lectureCount}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Lectures
                          </p>
                        </div>

                        <div className="rounded-xl bg-card/70 p-3">
                          <p className="text-xl font-semibold text-foreground">
                            {stats.termCount}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Academic terms
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl bg-card/70 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Terms practiced
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {stats.practicedTerms}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Practice attempts
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {stats.termAttempts}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            Correct term answers
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {stats.termCorrectAnswers}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            AI Practice sessions
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {stats.practiceSessions}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            AI Practice questions
                          </span>
                          <span className="text-sm font-semibold text-foreground">
                            {stats.sessionQuestions}
                          </span>
                        </div>
                      </div>

                      <p className="mt-4 text-xs font-medium text-muted-foreground">
                        {isSelected
                          ? "Click to show all lectures"
                          : "Click to view course lectures"}
                      </p>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() =>
                    setCourseFilter(
                      isNoCourseSelected ? "all" : "uncategorized",
                    )
                  }
                  aria-pressed={isNoCourseSelected}
                  className={`rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm ${noCourseColors.background} ${noCourseColors.border} ${
                    isNoCourseSelected
                      ? "ring-2 ring-primary ring-offset-2"
                      : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${noCourseColors.icon}`}
                    >
                      <BookOpen size={20} />
                    </div>

                    {isNoCourseSelected && (
                      <span className="rounded-full bg-card/80 px-2.5 py-1 text-xs font-medium text-primary">
                        Selected
                      </span>
                    )}
                  </div>

                  <h3 className="mt-4 font-semibold text-base text-foreground">
                    No course
                  </h3>

                  <p className="text-xs text-muted-foreground mt-1">
                    Lectures not assigned to a course
                  </p>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-card/70 p-3">
                      <p className="text-xl font-semibold text-foreground">
                        {uncategorizedLectures.length}
                      </p>
                      <p className="text-xs text-muted-foreground">Lectures</p>
                    </div>

                    <div className="rounded-xl bg-card/70 p-3">
                      <p className="text-xl font-semibold text-foreground">
                        {uncategorizedTermCount}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Academic terms
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 rounded-xl bg-card/70 p-3">
                    <p className="text-xs text-muted-foreground">
                      Assign these lectures to a course using the selector on
                      each lecture card.
                    </p>
                  </div>

                  <p className="mt-4 text-xs font-medium text-muted-foreground">
                    {isNoCourseSelected
                      ? "Click to show all lectures"
                      : "Click to view unassigned lectures"}
                  </p>
                </button>
              </div>
            )}
          </section>
{courseFilter !== "all" && courseFilter !== "uncategorized" && (
  <section className="mt-6 rounded-2xl border border-border bg-card p-5">
    <div className="flex items-center gap-3 mb-4">
      <div className="rounded-xl bg-secondary p-3">
        <FileText className="h-5 w-5 text-primary" />
      </div>

      <div>
        <h2 className="font-semibold text-foreground">
          Course Presentations
        </h2>
        <p className="text-sm text-muted-foreground">
          Upload slides directly to this course for Mock Exam preparation.
        </p>
      </div>
    </div>

    <input
  ref={coursePresentationInputRef}
  type="file"
  accept=".pdf,.ppt,.pptx"
  multiple
  className="hidden"
  onChange={handleCoursePresentationUpload}
/>

    <Button
      onClick={() => coursePresentationInputRef.current?.click()}
      disabled={isUploadingCoursePresentation}
    >
      <FileUp className="mr-2 h-4 w-4" />
      {isUploadingCoursePresentation
        ? "Uploading and processing..."
        : "Upload Presentations"}
    </Button>

    <p className="text-xs text-muted-foreground mt-2">
      PDF, PPT, or PPTX · Maximum 20 MB each · Select multiple files
    </p>

    {presentationUploadError && (
      <p className="text-sm text-red-600 mt-3" role="alert">
        {presentationUploadError}
      </p>
    )}

    <div className="mt-4 space-y-2">
      {presentations
        .filter((item) => item.course_id === courseFilter)
        .map((item) => (
          <div
  key={item.id}
  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
>
  <div className="flex min-w-0 items-center gap-3">
    <FileCheck className="h-5 w-5 shrink-0 text-primary" />
    <span className="min-w-0 break-all text-sm text-foreground">
      {item.file_name}
    </span>
  </div>

  <Button
    type="button"
    variant="outline"
    size="sm"
    className="shrink-0"
    onClick={() => handleOpenPresentation(item.id)}
  >
    Open
  </Button>
</div>
        ))}

      {presentations.filter(
        (item) => item.course_id === courseFilter,
      ).length === 0 && !isUploadingCoursePresentation && (
        <p className="text-sm text-muted-foreground">
          No presentations uploaded for this course yet.
        </p>
      )}
    </div>
  </section>
)}
          <div className="toolbar mt-8">
            <div className="search-wrap">
              <Search />
              <input
                className="search-input"
                aria-label="Search lectures"
                placeholder="Search your lectures..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <div className="field mb-0">
              <select
                aria-label="Filter lecture language"
                value={lang}
                onChange={(event) => setLang(event.target.value)}
              >
                <option>All languages</option>
                <option>English</option>
                <option>Korean</option>
              </select>
            </div>

            <div className="field mb-0">
              <select
                aria-label="Filter lectures by course"
                value={courseFilter}
                onChange={(event) => setCourseFilter(event.target.value)}
              >
                <option value="all">All courses</option>
                <option value="uncategorized">No course</option>

                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </select>
            </div>

            <span className="small ml-auto">
              {filtered.length}{" "}
              {filtered.length === 1 ? "lecture" : "lectures"}
            </span>
          </div>

          {deleteError && (
            <p className="text-sm text-destructive mt-3" role="alert">
              {deleteError}
            </p>
          )}

          <div className="grid gap-5 mt-5">
            {filtered.map((lecture) => {
              const courseName =
                courses.find(
                  (course) => course.id === lecture.course_id,
                )?.name ?? "No course";

              const courseColor = lecture.course_id
                ? getCourseColor(
                    courses.find(
                      (course) => course.id === lecture.course_id,
                    )?.color ?? "lavender",
                  )
                : noCourseColors;

              return (
                <article className="panel" key={lecture.id}>
                  <div className="flex flex-wrap items-start gap-4">
                    <span className="icon-box">
                      <BookOpen />
                    </span>

                    <div className="flex-1 min-w-0">
                      <span
                        className={`badge ${
                          lecture.lecture_language === "Korean"
                            ? "korean"
                            : ""
                        }`}
                      >
                        {lecture.lecture_language}
                      </span>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${courseColor.background} ${courseColor.border} text-foreground`}
                        >
                          {courseName}
                        </span>

                        <select
                          aria-label={`Change course for ${lecture.title}`}
                          value={lecture.course_id ?? ""}
                          disabled={
                            updatingCourseLectureId === lecture.id
                          }
                          onChange={(event) =>
                            void handleChangeCourse(
                              lecture.id,
                              event.target.value,
                            )
                          }
                          className="max-w-48 rounded-lg border bg-background px-2 py-1 text-xs"
                        >
                          <option value="">No course</option>

                          {courses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.name}
                            </option>
                          ))}
                        </select>

                        {updatingCourseLectureId === lecture.id && (
                          <span className="text-xs text-muted-foreground">
                            Saving...
                          </span>
                        )}
                      </div>

                      <h2 className="mt-3 break-words">{lecture.title}</h2>

                      <p className="sub text-xs">Saved lecture</p>

                      <div className="meta mt-5">
                        <span className="small">
                          {new Date(
                            lecture.created_at,
                          ).toLocaleDateString()}
                        </span>

                        <span className="small flex items-center gap-1">
                          <Clock size={13} />
                          {Math.floor(lecture.duration / 60)}:
                          {String(lecture.duration % 60).padStart(2, "0")}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button asChild variant="outline">
                        <Link
                          to="/lectures/$lectureId"
                          params={{ lectureId: lecture.id }}
                        >
                          Open <ArrowRight />
                        </Link>
                      </Button>

                      <Button
                        variant="outline"
                        size="icon"
                        disabled={deletingLectureId === lecture.id}
                        onClick={() =>
                          void handleDeleteLecture(
                            lecture.id,
                            lecture.title,
                          )
                        }
                        aria-label={`Delete ${lecture.title}`}
                        title="Delete lecture"
                      >
                        {deletingLectureId === lecture.id ? (
                          "..."
                        ) : (
                          <Trash2 size={16} />
                        )}
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {filtered.length === 0 && (
            <p className="panel text-center text-muted-foreground mt-5">
              No lectures match your search or selected filters.
            </p>
          )}
        </>
      )}
    </Shell>
  );
}

// ------------------------------------------------------
// LIVE LECTURE
// ------------------------------------------------------

export function LiveLecture() {
  const { nativeLanguage } = useLanguagePreference();

  const [selectedNativeLanguage, setSelectedNativeLanguage] =
    useState(nativeLanguage);

  useEffect(() => {
    setSelectedNativeLanguage(nativeLanguage);
  }, [nativeLanguage]);

  const [lang, setLang] = useState("English");
  const [lectureMode, setLectureMode] = useState<
  "terms" | "transcript"
>("terms");
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [academicTerms, setAcademicTerms] = useState<AcademicTerm[]>([]);
  const [isAnalyzingTerms, setIsAnalyzingTerms] = useState(false);
  const [termsError, setTermsError] = useState("");
  const [elapsedTime, setElapsedTime] = useState(0);
  const [recordingError, setRecordingError] = useState("");
  const [lectureId, setLectureId] = useState<string | null>(null);
  const [lectureTitle, setLectureTitle] = useState("");
  const [lectureTopic, setLectureTopic] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState("");
  // Lexi sees the most recent part of the live transcript, never the whole recording.
  useLexiPage({
    section: "Live Lecture",
    ...(lectureTitle.trim() ? { lecture: lectureTitle.trim() } : {}),
    ...(transcript.trim() ? { material: transcript.trim().slice(-4000) } : {}),
  });

  const [courses, setCourses] = useState<
    Awaited<ReturnType<typeof getMyCourses>>
  >([]);

  useEffect(() => {
    const loadCourses = async () => {
      try {
        const result = await getMyCourses();
        setCourses(result);
      } catch (error) {
        console.error("Load courses error:", error);
      }
    };

    void loadCourses();
  }, []);

  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  // An unsaved lecture is kept on this device: see src/lib/work-drafts.ts.
  const [draftKey, setDraftKey] = useState<string | null>(null);
  const [lectureWorkId, setLectureWorkId] = useState("");
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<"new" | "discard" | null>(null);
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsedTime;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  const socketRef = useRef<
    Awaited<ReturnType<DeepgramClient["listen"]["v1"]["connect"]>> | null
  >(null);

  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pendingTermsTextRef = useRef("");
  const isAnalyzingTermsRef = useRef(false);
  const academicTermsRef = useRef<AcademicTerm[]>([]);
  const lectureTitleRef = useRef(lectureTitle);
  const lectureTopicRef = useRef(lectureTopic);
  const lectureLanguageRef = useRef(lang);
  const nativeLanguageRef = useRef(nativeLanguage);

  // These refs prevent late microphone or Deepgram events from
  // updating a recording after it has been paused or stopped.
  const pausedRef = useRef(false);
  const recordingSessionRef = useRef(0);
  const recordingActiveRef = useRef(false);
  const reconnectingRef = useRef(false);
  const resumingRef = useRef(false);
  const transcriptRef = useRef("");
  const [connectionStatus, setConnectionStatus] = useState<
    "idle" | "connecting" | "connected" | "reconnecting" | "interrupted"
  >("idle");

  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const termsScrollRef = useRef<HTMLDivElement | null>(null);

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
      const key = lectureDraftKey(userId);
      const draft = readDraft(key, lectureDraftSchema);
      // Never overwrite a recording that started before the saved copy was read.
      if (draft && !recordingActiveRef.current && !transcriptRef.current) {
        transcriptRef.current = draft.transcript;
        academicTermsRef.current = draft.terms;
        pendingTermsTextRef.current = draft.pendingTerms;
        setTranscript(draft.transcript);
        setAcademicTerms(draft.terms);
        setElapsedTime(draft.elapsed);
        setLectureTitle(draft.title);
        setLectureTopic(draft.topic);
        setSelectedCourseId(draft.courseId);
        setLang(draft.language);
        setLectureMode(draft.mode);
        setLectureWorkId(draft.id);
        // The microphone is never on after a reload: an interrupted recording comes back paused.
        if (draft.state !== "stopped") {
          pausedRef.current = true;
          recordingActiveRef.current = true;
          setIsRecording(true);
          setIsPaused(true);
        }
        setRestoredAt(draft.savedAt);
      }
      setDraftKey(key);
    })();
    return () => { cancelled = true; };
  }, []);

  const lectureDraft = useMemo<LectureDraft | null>(() => {
    if (!transcript.trim() || lectureId) return null;
    return {
      version: 1,
      id: lectureWorkId,
      savedAt: Date.now(),
      title: lectureTitle,
      topic: lectureTopic,
      courseId: selectedCourseId,
      language: lang,
      mode: lectureMode,
      transcript,
      terms: academicTerms.map(({ term, translation, definition, context }) => ({ term, translation, definition, context })),
      pendingTerms: pendingTermsTextRef.current,
      elapsed: elapsedRef.current,
      state: isRecording ? (isPaused ? "paused" : "recording") : "stopped",
    };
  }, [transcript, lectureId, lectureWorkId, lectureTitle, lectureTopic, selectedCourseId, lang, lectureMode, academicTerms, isRecording, isPaused]);
  const autosave = useAutosave(draftKey, lectureDraft, 800);
  const unsavedLecture = lectureDraft !== null;

  academicTermsRef.current = academicTerms;
  lectureTitleRef.current = lectureTitle;
  lectureTopicRef.current = lectureTopic;
  lectureLanguageRef.current = lang;
  nativeLanguageRef.current = selectedNativeLanguage;

  async function analyzePendingTerms() {
  if (lectureMode !== "terms") return;

  const pending = takePendingTranscript(pendingTermsTextRef.current);
  const transcriptChunk = pending.chunk;

  if (
    !transcriptChunk ||
    isAnalyzingTermsRef.current ||
    pausedRef.current
  ) {
    return;
  }

    const sessionId = recordingSessionRef.current;

    pendingTermsTextRef.current = pending.remaining;
    isAnalyzingTermsRef.current = true;
    setIsAnalyzingTerms(true);

    let completed = false;
    setTermsError("");
    try {
      const result = await continueAfterPause(() => analyzeLectureTerms({
        data: {
          transcript: transcriptChunk,
          lectureLanguage: lectureLanguageRef.current,
          nativeLanguage: nativeLanguageRef.current,
          lectureTitle: lectureTitleRef.current,
          lectureTopic: lectureTopicRef.current,
          existingTerms: academicTermsRef.current.map(
            (term) => term.term,
          ),
        },
      }), { label: "Academic terms from your recording" });

      // Keep completed analysis even when recording is paused or stopped.
      if (sessionId !== recordingSessionRef.current) return;
      completed = true;

      const existing = new Set(academicTermsRef.current.map((term) => term.term.toLowerCase()));
      const newTerms = result.terms.filter((term) => !existing.has(term.term.toLowerCase()));
      const updatedTerms = [...academicTermsRef.current, ...newTerms];
      // Update the ref before draining: React may defer state updates until after the next request.
      academicTermsRef.current = updatedTerms;
      setAcademicTerms(updatedTerms);
    } catch (error) {
      console.error("Academic terms analysis failed:", error);

      if (sessionId === recordingSessionRef.current) {
        setTermsError(`${error instanceof Error ? error.message : "Term analysis could not finish."} Pending transcript is kept. Retry pending terms before saving.`);
        pendingTermsTextRef.current = [
          transcriptChunk,
          pendingTermsTextRef.current,
        ]
          .filter(Boolean)
          .join(" ");
      }
    } finally {
      isAnalyzingTermsRef.current = false;
      setIsAnalyzingTerms(false);
      // Drain final segments arriving during a request, even after Stop.
      if (completed && sessionId === recordingSessionRef.current && !pausedRef.current && pendingTermsTextRef.current.trim()) void analyzePendingTerms();
    }
  }

  const createMediaRecorder = (
    stream: MediaStream,
    socket: NonNullable<typeof socketRef.current>,
    sessionId: number,
  ) => {
    const mimeType = MediaRecorder.isTypeSupported("audio/webm")
      ? "audio/webm"
      : "audio/mp4";

    const mediaRecorder = new MediaRecorder(stream, {
      mimeType,
    });

    const audioTrack = stream.getTracks()[0];
    if (audioTrack && typeof audioTrack.addEventListener === "function") {
      audioTrack.addEventListener("ended", () => {
        if (sessionId !== recordingSessionRef.current || streamRef.current !== stream) return;
        markInterruptedRef.current("The microphone was stopped by the browser or the device. Your transcript is safe — press Resume to continue.");
      });
    }

    mediaRecorder.ondataavailable = (event) => {
      if (
        event.data.size > 0 &&
        socket.readyState === 1 &&
        !pausedRef.current &&
        sessionId === recordingSessionRef.current
      ) {
        socket.sendMedia(event.data);
      }
    };

    return mediaRecorder;
  };

  const delay = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Opens a fresh Deepgram connection for the CURRENT lecture session.
  // The transcript, terms and timer are never reset here.
  const openLectureSocket = async (sessionId: number) => {
    const tokenResult = await getDeepgramTemporaryToken();

    if (!tokenResult.success || !tokenResult.token) {
      throw new Error(
        tokenResult.message || "Could not get a Deepgram token.",
      );
    }

    if (sessionId !== recordingSessionRef.current) return null;

    const client = new DeepgramClient({
      accessToken: tokenResult.token,
    });

    const socket = await client.listen.v1.connect({
      model: "nova-3",
      language: lectureLanguageRef.current === "English" ? "en" : "ko",
      smart_format: "true",
      interim_results: "true",
    });

    socket.on("message", (message) => {
      // Ignore late results received while paused, after this session
      // ended, or from a connection that has already been replaced.
      if (
        sessionId !== recordingSessionRef.current ||
        socketRef.current !== socket ||
        pausedRef.current
      ) {
        return;
      }

      if (message.type !== "Results") return;

      const text = message.channel.alternatives[0]?.transcript ?? "";

      if (!text) return;

      if (message.is_final) {
        const previous = transcriptRef.current;
        const next = appendTranscriptSegment(previous, text);

        // A repeated segment (for example after reconnecting) is skipped.
        if (next !== previous) {
          transcriptRef.current = next;
          pendingTermsTextRef.current = [
            pendingTermsTextRef.current,
            next.slice(previous.length).trim(),
          ]
            .filter(Boolean)
            .join(" ");
          setTranscript(next);
        }

        setInterimTranscript("");
      } else {
        setInterimTranscript(text);
      }
    });

    socket.on("error", (error) => {
      console.error("Lecture connection error:", error.message);
    });

    socket.on("close", () => {
      if (
        socketRef.current !== socket ||
        sessionId !== recordingSessionRef.current
      ) {
        return;
      }

      socketRef.current = null;
      socket.close();

      // While paused the connection is simply reopened on Resume.
      if (pausedRef.current || !recordingActiveRef.current) return;

      void reconnectActiveRecording(sessionId);
    });

    socket.connect();
    await socket.waitForOpen();

    if (sessionId !== recordingSessionRef.current) {
      socket.close();
      return null;
    }

    socketRef.current = socket;
    return socket;
  };

  // The connection dropped while recording: reconnect in the same
  // lecture session and restart the recorder on the open microphone.
  const reconnectActiveRecording = async (sessionId: number) => {
    if (reconnectingRef.current) return;
    reconnectingRef.current = true;
    setConnectionStatus("reconnecting");

    const oldRecorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (oldRecorder && oldRecorder.state !== "inactive") oldRecorder.stop();

    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const socket = await openLectureSocket(sessionId);
          if (!socket) return;

          if (pausedRef.current || !recordingActiveRef.current) return;

          const stream = streamRef.current;
          if (stream) {
            const mediaRecorder = createMediaRecorder(
              stream,
              socket,
              sessionId,
            );
            mediaRecorderRef.current = mediaRecorder;
            mediaRecorder.start(250);
          }

          setConnectionStatus("connected");
          setRecordingError("");
          return;
        } catch (error) {
          console.error("Lecture reconnect attempt failed:", error);
          await delay(1000 * (attempt + 1));
          if (sessionId !== recordingSessionRef.current) return;
        }
      }

      // Could not reconnect: keep the same lecture, paused, so the
      // student can press Resume without losing the transcript.
      pausedRef.current = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setIsPaused(true);
      setInterimTranscript("");
      setConnectionStatus("interrupted");
      setRecordingError(
        "The connection was interrupted. Your transcript is safe — press Resume to reconnect.",
      );
    } finally {
      reconnectingRef.current = false;
    }
  };

  // The browser or system ended the microphone: say so instead of showing "Recording".
  const markInterrupted = (message: string) => {
    if (!recordingActiveRef.current || pausedRef.current) return;
    pausedRef.current = true;
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    try { if (recorder && recorder.state !== "inactive") recorder.stop(); } catch { /* already stopped */ }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsPaused(true);
    setInterimTranscript("");
    setConnectionStatus("interrupted");
    setRecordingError(message);
  };
  const markInterruptedRef = useRef(markInterrupted);
  markInterruptedRef.current = markInterrupted;

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible" || !recordingActiveRef.current || pausedRef.current) return;
      const recorder = mediaRecorderRef.current;
      const tracks = streamRef.current?.getTracks() ?? [];
      const micEnded = tracks.some((track) => track.readyState === "ended");
      if (recorder && (recorder.state !== "recording" || micEnded)) {
        markInterruptedRef.current("Recording stopped while this tab was in the background. Your transcript is safe — press Resume to continue.");
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);

  const discardLecture = () => {
    recordingSessionRef.current += 1;
    pausedRef.current = false;
    recordingActiveRef.current = false;
    socketRef.current?.close();
    socketRef.current = null;
    transcriptRef.current = "";
    pendingTermsTextRef.current = "";
    academicTermsRef.current = [];
    setTranscript("");
    setInterimTranscript("");
    setAcademicTerms([]);
    setElapsedTime(0);
    setIsRecording(false);
    setIsPaused(false);
    setTermsError("");
    setRecordingError("");
    setSaveMessage("");
    setConnectionStatus("idle");
    setRestoredAt(null);
    setLectureWorkId("");
    if (draftKey) clearDraft(draftKey);
  };

  const requestStart = () => {
    if (unsavedLecture) setConfirmAction("new");
    else void startRecording();
  };

  const startRecording = async () => {
    const sessionId = recordingSessionRef.current + 1;
    recordingSessionRef.current = sessionId;
    pausedRef.current = false;
    recordingActiveRef.current = true;

    try {
      setRecordingError("");
      setSaveMessage("");
      setTranscript("");
      transcriptRef.current = "";
      setInterimTranscript("");
      setAcademicTerms([]);
      academicTermsRef.current = [];
      setElapsedTime(0);
      setIsPaused(false);
      setLectureId(null);
      setLectureWorkId(newWorkId());
      setRestoredAt(null);
      pendingTermsTextRef.current = "";
      setTermsError("");
      setConnectionStatus("connecting");

      const socket = await openLectureSocket(sessionId);

      if (!socket) return;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      if (
        sessionId !== recordingSessionRef.current ||
        pausedRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        socket.close();
        return;
      }

      streamRef.current = stream;

      const mediaRecorder = createMediaRecorder(
        stream,
        socket,
        sessionId,
      );

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(250);

      setIsRecording(true);
      setIsPaused(false);
      setConnectionStatus("connected");
    } catch (error) {
      console.error("Recording error:", error);

      if (sessionId === recordingSessionRef.current) {
        recordingSessionRef.current += 1;
      }

      pausedRef.current = false;
      recordingActiveRef.current = false;
      setConnectionStatus("idle");

      setRecordingError(
        error instanceof Error
          ? error.message
          : "Could not start recording.",
      );

      const failedSocket = socketRef.current;
      socketRef.current = null;
      failedSocket?.close();

      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;

      mediaRecorderRef.current = null;

      setIsRecording(false);
      setIsPaused(false);
    }
  };

  const pauseRecording = () => {
    const mediaRecorder = mediaRecorderRef.current;

    if (
      !mediaRecorder ||
      mediaRecorder.state !== "recording" ||
      pausedRef.current
    ) {
      return;
    }

    // Set this first so that any late Deepgram messages are ignored.
    pausedRef.current = true;

    // Stop the recorder and release the microphone completely.
    mediaRecorderRef.current = null;
    mediaRecorder.stop();

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    setIsPaused(true);
    setInterimTranscript("");
  };

  const resumeRecording = async () => {
    const sessionId = recordingSessionRef.current;

    if (
      !pausedRef.current ||
      !recordingActiveRef.current ||
      resumingRef.current
    ) {
      return;
    }

    resumingRef.current = true;

    try {
      setRecordingError("");

      // Deepgram closes idle connections, so a pause of more than a few
      // seconds usually needs a new connection. Reconnect transparently
      // and keep the same lecture, transcript and timer.
      let socket = socketRef.current;

      if (!socket || connectionNeedsReconnect(socket.readyState)) {
        setConnectionStatus("reconnecting");
        socketRef.current = null;
        socket?.close();
        socket = await openLectureSocket(sessionId);
        if (!socket) return;
      }

      // Request microphone access again instead of resuming the
      // previous MediaRecorder and its old audio stream.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      // The user may have pressed Stop while the permission dialog
      // was open. In that case, immediately release this new stream.
      if (
        sessionId !== recordingSessionRef.current ||
        !pausedRef.current ||
        !recordingActiveRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      const mediaRecorder = createMediaRecorder(
        stream,
        socket,
        sessionId,
      );

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(250);

      // Resume processing only after the new recorder has started.
      pausedRef.current = false;

      setIsPaused(false);
      setConnectionStatus("connected");
    } catch (error) {
      console.error("Resume recording error:", error);

      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      mediaRecorderRef.current = null;

      setConnectionStatus("interrupted");
      setRecordingError(
        error instanceof DOMException
          ? "Could not resume recording. Please allow microphone access and press Resume again."
          : "Could not reconnect to the lecture transcription. Your transcript is safe — press Resume to try again.",
      );

      // Keep the lecture paused so the user can try again.
      pausedRef.current = true;
      setIsPaused(true);
    } finally {
      resumingRef.current = false;
    }
  };

  const handleSaveLecture = async () => {
    try {
      setIsSaving(true);
      setSaveMessage("");

      // Sent with this recording's own id, so repeating it after a dropped connection cannot save it twice.
      const result = await retrySave(() => saveLecture({
        data: {
          ...(isWorkId(lectureWorkId) ? { clientId: lectureWorkId } : {}),
          title: lectureTitle,
          lectureLanguage: lang,
          duration: elapsedTime,
          transcript: transcript.trim(),
          academicTerms: lectureMode === "terms" ? academicTerms : [],
          courseId: selectedCourseId || null,
        },
      }));

      if (!result.success) {
        throw new Error(result.message);
      }

      setLectureId(result.lectureId);
      setRestoredAt(null);
      setSaveMessage("Lecture saved successfully!");
    } catch (error) {
      console.error("Save lecture error:", error);

      setSaveMessage(
        `${error instanceof Error ? error.message : "Could not save the lecture."} Your transcript is still kept on this device — check your connection and press Save Lecture again.`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const stopRecording = () => {
    const mediaRecorder = mediaRecorderRef.current;

    // Allow the final audio chunk to be sent when Stop is pressed.
    // Unlike Pause, Stop should finish the current recording.
    pausedRef.current = false;
    recordingActiveRef.current = false;
    setConnectionStatus("idle");

    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.onstop = () => {
        socketRef.current?.close();
        socketRef.current = null;

        if (lectureMode === "terms") {
  void analyzePendingTerms();
}
      };

      mediaRecorder.stop();
    } else {
      socketRef.current?.close();
      socketRef.current = null;

      if (lectureMode === "terms") {
  void analyzePendingTerms();
}
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;

    setIsRecording(false);
    setIsPaused(false);
    setInterimTranscript("");
  };

  useEffect(() => {
    if (!isRecording || isPaused) return;

    const interval = setInterval(() => {
      setElapsedTime((seconds) => seconds + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [isRecording, isPaused]);

  useEffect(() => {
  if (
    !isRecording ||
    isPaused ||
    Boolean(termsError) ||
    lectureMode !== "terms"
  ) {
    return;
  }

  const interval = setInterval(() => {
    void analyzePendingTerms();
  }, 5000);

  return () => clearInterval(interval);
}, [isRecording, isPaused, lectureMode, termsError]);

  useEffect(() => {
    const container = transcriptScrollRef.current;

    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [transcript, interimTranscript, academicTerms]);

  useEffect(() => {
    const container = termsScrollRef.current;

    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [academicTerms.length]);

  useEffect(() => {
    return () => {
      // Invalidate pending asynchronous operations when leaving
      // the page so they cannot update an unmounted component.
      recordingSessionRef.current += 1;
      pausedRef.current = true;

      if (timerRef.current) {
        clearInterval(timerRef.current);
      }

      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }

      streamRef.current?.getTracks().forEach((track) => track.stop());
      socketRef.current?.close();
    };
  }, []);

  const renderHighlightedText = (text: string) => {
    const segments = getHighlightedSegments(text, academicTerms);

    return segments.map((segment, index) => {
      if (segment.termIndex === null) {
        return <span key={`text-${index}`}>{segment.text}</span>;
      }

      const termIndex = segment.termIndex;

      return (
        <button
          key={`term-${index}-${termIndex}`}
          type="button"
          className="inline rounded-md bg-primary/15 px-1 py-0.5 font-semibold text-primary underline decoration-primary/40 decoration-dotted underline-offset-4 transition-colors hover:bg-primary/25"
          title={`View ${academicTerms[termIndex]?.term}`}
          onClick={() => {
            document
              .getElementById(`academic-term-${termIndex}`)
              ?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
          }}
        >
          {segment.text}
        </button>
      );
    });
  };

  return (
    <Shell title="Live Lecture">
      <div className="page-heading">
        <div>
          <h1>Start a new lecture</h1>
          <p className="sub">
            Be present in class. Keep the important words close.
          </p>
        </div>

        <span className="badge">
          {isPaused
            ? connectionStatus === "interrupted"
              ? "Connection interrupted"
              : "Paused"
            : isRecording
              ? connectionStatus === "reconnecting"
                ? "Reconnecting…"
                : "Recording"
              : isSaving
                ? "Saving…"
                : unsavedLecture
                  ? "Stopped · not saved yet"
                  : lectureId
                    ? "Saved"
                    : "Not recording"}
        </span>
      </div>

      {restoredAt !== null && (
        <div className="restore-note" role="status">
          <div>
            <p>
              <strong>Your unsaved lecture was restored.</strong> Last kept {new Date(restoredAt).toLocaleString()}.
            </p>
            <p>
              {isRecording
                ? "Recording stopped when this page was closed or left, so anything said since then was not captured. Press Resume to keep recording into the same lecture, or Stop and then Save Lecture."
                : "It is not in your lectures yet. Add a title if needed and press Save Lecture."}
            </p>
          </div>
          <div className="restore-actions">
            <Button type="button" variant="ghost" size="sm" onClick={() => setRestoredAt(null)}>Dismiss</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmAction("discard")}>Discard</Button>
          </div>
        </div>
      )}

      <div className="two-columns">
        <section className="panel">
          <h2>Lecture details</h2>
          <div className="field mt-6">
  <label htmlFor="lecture-mode">Lecture mode</label>

  <select
    id="lecture-mode"
    value={lectureMode}
    onChange={(event) =>
      setLectureMode(
        event.target.value as "terms" | "transcript",
      )
    }
    disabled={isRecording}
  >
    <option value="terms">
      Academic Terms + Transcript
    </option>
    <option value="transcript">
      Transcript Only
    </option>
  </select>

  <p className="text-xs text-muted-foreground mt-2">
    {lectureMode === "terms"
      ? "AI identifies important academic terms and highlights them in your transcript."
      : "Record and transcribe your lecture without AI academic term analysis."}
  </p>
</div>

          <div className="field mt-6">
            <label htmlFor="lecture-title">Lecture title</label>
            <input
              id="lecture-title"
              placeholder="e.g. Introduction to Microeconomics"
              value={lectureTitle}
              onChange={(event) => setLectureTitle(event.target.value)}
              disabled={isRecording}
            />
          </div>

          <div className="field">
            <label htmlFor="lecture-topic">Lecture topic / Subject</label>
            <input
              id="lecture-topic"
              placeholder="e.g. Microeconomics, Biology, Business Statistics"
              value={lectureTopic}
              onChange={(event) => setLectureTopic(event.target.value)}
              disabled={isRecording}
            />
          </div>

          <div className="field">
            <label htmlFor="lecture-course">Course</label>
            <select
              id="lecture-course"
              value={selectedCourseId}
              onChange={(event) =>
                setSelectedCourseId(event.target.value)
              }
              disabled={isRecording}
            >
              <option value="">No course selected</option>

              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>

            <p className="text-xs text-muted-foreground mt-2">
              Choose a course to keep this lecture organized.
            </p>
          </div>

          <div className="field">
            <label htmlFor="lecture-language">Lecture language</label>
            <select
              id="lecture-language"
              value={lang}
              onChange={(event) => setLang(event.target.value)}
              disabled={isRecording}
            >
              <option>English</option>
              <option>Korean</option>
            </select>
          </div>

          <NativeLanguageSelect
            id="native-language"
            value={selectedNativeLanguage}
            onChange={setSelectedNativeLanguage}
          />

          <div className="flex flex-wrap gap-3 mt-6">
            <Button onClick={requestStart} disabled={isRecording || isAnalyzingTerms || Boolean(termsError)}>
              <Circle />
              Start Recording
            </Button>

            {isRecording && !isPaused && (
              <Button onClick={pauseRecording} variant="outline">
                Pause
              </Button>
            )}

            {isRecording && isPaused && (
              <Button onClick={() => void resumeRecording()}>
                <Mic />
                Resume
              </Button>
            )}

            <Button
              onClick={stopRecording}
              disabled={!isRecording}
              variant="outline"
            >
              <Square />
              Stop
            </Button>

            <Button
              onClick={handleSaveLecture}
              disabled={
  isRecording ||
  isSaving ||
  (lectureMode === "terms" && (isAnalyzingTerms || Boolean(termsError))) ||
  !transcript.trim()
}
            >
              {isSaving
                ? "Saving..."
                : lectureMode === "terms" && isAnalyzingTerms
                  ? "Analyzing terms..."
                  : "Save Lecture"}
            </Button>
          </div>

          {isRecording && connectionStatus === "reconnecting" && (
            <p className="text-sm mt-4" role="status">
              Reconnecting to live transcription… your lecture and
              transcript are safe.
            </p>
          )}

          {termsError && <div className="mt-4" role="alert"><p className="text-sm text-destructive">{termsError}</p><Button variant="outline" disabled={isAnalyzingTerms || isPaused} onClick={() => void analyzePendingTerms()}><RefreshCw size={16} />Retry pending terms</Button></div>}
          {recordingError && (
            <p className="text-sm text-destructive mt-4" role="alert">
              {recordingError}
            </p>
          )}

          {saveMessage && (
            <p className="text-sm mt-3" role="status">
              {saveMessage}
            </p>
          )}
        </section>

        <section className="panel">
          <div className="panel-title">
            <h2>Live Transcription</h2>

            <span className="small">
              {String(Math.floor(elapsedTime / 60)).padStart(2, "0")}:
              {String(elapsedTime % 60).padStart(2, "0")}
            </span>
          </div>

          <div className="mt-4">
            <div className="rounded-xl border bg-background/50 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
                <span className="text-xs font-semibold">
                  Lecture Transcript · {lang}
                </span>

                <span className="text-xs text-muted-foreground">
                  {isRecording
                    ? isPaused
                      ? "Paused"
                      : "Listening..."
                    : "Transcript"}
                </span>
              </div>
              {unsavedLecture && (
                <div className="px-3 py-1.5 border-b">
                  <SaveStatus state={autosave.state} onRetry={autosave.retry} savedLabel="Transcript kept on this device until you save the lecture" />
                </div>
              )}

              <div
                ref={transcriptScrollRef}
                className="h-80 overflow-y-auto p-4"
              >
                {!transcript &&
                  !interimTranscript &&
                  !isRecording && (
                    <div className="flex h-full min-h-28 flex-col items-center justify-center text-center">
                      <Mic
                        size={26}
                        className="text-muted-foreground mb-2"
                      />

                      <p className="sub text-sm">
                        Your lecture transcript will appear here.
                      </p>
                    </div>
                  )}

                <p className="leading-loose whitespace-pre-wrap text-sm">
                  {renderHighlightedText(transcript)}

                  {interimTranscript && (
                    <span className="text-muted-foreground">
                      {transcript ? " " : ""}
                      {renderHighlightedText(interimTranscript)}
                    </span>
                  )}
                </p>

                {isPaused && (
                  <p className="text-xs text-muted-foreground mt-3">
                    Recording is paused.
                  </p>
                )}
              </div>
            </div>
          </div>

          <p className="text-xs text-muted-foreground mt-3">
            Academic terms are highlighted in your lecture transcript.
          </p>
        </section>
      </div>
{lectureMode === "terms" && (
      <section className="panel section-gap">
        <div className="panel-title">
          <div>
            <h2>Academic Terms</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Key concepts identified from your lecture
            </p>
          </div>

          <span className="small">
            {isAnalyzingTerms
              ? "Analyzing..."
              : `${academicTerms.length} terms found`}
          </span>
        </div>

        {academicTerms.length === 0 ? (
          <div className="text-center py-8">
            <Sparkles
              size={25}
              className="mx-auto mb-3 text-muted-foreground"
            />

            <p className="sub text-sm">
              {isRecording
                ? "Important subject-specific terms will appear here as your lecture progresses."
                : "Start recording to discover important academic terms from your lecture."}
            </p>
          </div>
        ) : (
          <div
            ref={termsScrollRef}
            className="flex max-h-[520px] flex-col gap-4 mt-5 overflow-y-auto pr-3"
          >
            {academicTerms.map((item, index) => (
              <div
                id={`academic-term-${index}`}
                key={`${item.term}-${index}`}
                className="scroll-mt-24 rounded-xl border bg-background p-4"
              >
                <div className="flex flex-col gap-2">
                  <h3 className="font-semibold text-base">
                    {item.term}
                  </h3>

                  <span className="badge w-fit">
                    {item.translation}
                  </span>
                </div>

                <div className="mt-3">
                  <p className="text-sm leading-relaxed">
                    {item.definition}
                  </p>

                  <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                    <strong>Context:</strong> {item.context}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
)}
      <LeaveGuard
        when={isRecording && !isPaused}
        title="Leave while recording?"
        text="Recording stops if you leave this page. The transcript so far is kept on this device and will be here when you come back, but anything said while you are away will not be captured."
        leaveLabel="Stop and Leave"
        stayLabel="Keep Recording"
      />
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === "new" ? "Start a new recording?" : "Discard this lecture?"}
        text="The current lecture has not been saved. Its transcript and terms will be deleted from this device and cannot be recovered."
        confirmLabel={confirmAction === "new" ? "Discard and Start New" : "Discard Lecture"}
        cancelLabel="Keep Lecture"
        onConfirm={() => {
          const action = confirmAction;
          setConfirmAction(null);
          if (action === "new") void startRecording();
          else discardLecture();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </Shell>
  );
}

// ------------------------------------------------------
// LECTURE DETAIL
// ------------------------------------------------------

type SavedAcademicTerm = {
  term: string;
  translation: string;
  definition: string;
  context: string;
  known?: boolean;
};

export function LectureDetail({ id }: { id: string }) {
  const { nativeLanguage } = useLanguagePreference();

  const [lecture, setLecture] = useState<
    Awaited<ReturnType<typeof getLectureById>> | null
  >(null);
  useLexiPage(lecture ? { lecture: lecture.title } : null);

  const [isUploadingPresentation, setIsUploadingPresentation] =
    useState(false);
  const [isDeletingPresentation, setIsDeletingPresentation] =
    useState(false);
  const [presentationError, setPresentationError] = useState("");
  const [presentationMessage, setPresentationMessage] = useState("");
  const presentationFileInputRef = useRef<HTMLInputElement>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isUpdatingTerms, setIsUpdatingTerms] = useState(false);
  const [termMessage, setTermMessage] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [isAnalyzingSelection, setIsAnalyzingSelection] = useState(false);
  const [selectedTermPreview, setSelectedTermPreview] =
    useState<SavedAcademicTerm | null>(null);
  const [selectionError, setSelectionError] = useState("");

  useEffect(() => {
    let isMounted = true;

    const loadLecture = async () => {
      try {
        setIsLoading(true);
        setLoadError("");

        const result = await getLectureById({
          data: { id },
        });

        if (isMounted) {
          setLecture(result);
        }
      } catch (error) {
        console.error("Load lecture error:", error);

        if (isMounted) {
          setLoadError("Could not load this lecture.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadLecture();

    return () => {
      isMounted = false;
    };
  }, [id]);

  const l = lecture;

  if (isLoading) {
    return (
      <Shell title="Lecture">
        <p className="panel text-center">Loading your lecture...</p>
      </Shell>
    );
  }

  if (loadError) {
    return (
      <Shell title="Lecture">
        <p className="panel text-center">{loadError}</p>

        <Button asChild className="mt-6">
          <Link to="/lectures">Back to My Lectures</Link>
        </Button>
      </Shell>
    );
  }

  if (!l) {
    return (
      <Shell title="Lecture">
        <h1>Lecture not found</h1>

        <Button asChild className="mt-6">
          <Link to="/lectures">Back to My Lectures</Link>
        </Button>
      </Shell>
    );
  }

  const savedAcademicTerms: SavedAcademicTerm[] =
    Array.isArray(l.academic_terms)
      ? (l.academic_terms as SavedAcademicTerm[])
      : [];

  const handleUpdateTerms = async (
    updatedTerms: SavedAcademicTerm[],
  ) => {
    try {
      setIsUpdatingTerms(true);
      setTermMessage("");

      await updateLectureAcademicTerms({
        data: {
          lectureId: id,
          academicTerms: updatedTerms,
        },
      });

      const updatedLecture = await getLectureById({
        data: { id },
      });

      setLecture(updatedLecture);
      setTermMessage("Academic Terms updated successfully.");

      return true;
    } catch (error) {
      console.error("Update academic terms error:", error);
      setTermMessage(
        "Could not update Academic Terms. Please try again.",
      );

      return false;
    } finally {
      setIsUpdatingTerms(false);
    }
  };

  const handleAnalyzeSelection = async () => {
    if (!selectedText.trim()) return;

    try {
      setIsAnalyzingSelection(true);
      setSelectionError("");
      setSelectedTermPreview(null);

      const result = await continueAfterPause(() => analyzeSelectedAcademicTerm({
        data: {
          lectureId: id,
          selectedText,
          transcript: l.transcript ?? "",
          lectureLanguage: l.lecture_language,
          nativeLanguage,
        },
      }), { label: "The explanation" });

      setSelectedTermPreview(result);
    } catch (error) {
      console.error("Analyze selected text error:", error);
      setSelectionError(
        "Could not analyze this text. Please try again.",
      );
    } finally {
      setIsAnalyzingSelection(false);
    }
  };

  const handlePresentationUpload = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    setPresentationError("");
    setPresentationMessage("");

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (!extension || !["pdf", "ppt", "pptx"].includes(extension)) {
      setPresentationError(
        "Please upload a PDF, PPT, or PPTX file.",
      );
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setPresentationError("The file must be smaller than 20 MB.");
      return;
    }

    setIsUploadingPresentation(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        throw new Error(
          "Please sign in again before uploading a presentation.",
        );
      }

      const safeFileName = file.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_",
      );

      const newPath = () => `${authData.user.id}/${id}/${crypto.randomUUID()}-${safeFileName}`;

      const mimeTypes: Record<string, string> = {
        pdf: "application/pdf",
        ppt: "application/vnd.ms-powerpoint",
        pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      };

      // Upload once; a temporary Gemini limit repeats only processing of this stored object.
const storagePath = newPath();
const { error: uploadError } = await supabase.storage
        .from("lecture-presentations")
        .upload(storagePath, file, {
          upsert: false,
          contentType: file.type || mimeTypes[extension],
        });

      if (uploadError) {
        throw uploadError;
      }

      await continueAfterPause(async () => {
      await processLecturePresentation({
        data: {
          lectureId: id,
          storagePath,
          fileName: file.name,
        },
      });
}, { label: `Reading ${file.name}` });

      const updatedLecture = await getLectureById({
        data: { id },
      });

      setLecture(updatedLecture);
      setPresentationMessage("Presentation uploaded successfully.");
    } catch (error) {
      console.error("Presentation upload failed:", error);

      setPresentationError(
        error instanceof Error
          ? error.message
          : "Could not upload the presentation. Please try again.",
      );
    } finally {
      setIsUploadingPresentation(false);
    }
  };

  const handlePresentationDelete = async () => {
    if (!l.presentation_path) return;

    setIsDeletingPresentation(true);
    setPresentationError("");
    setPresentationMessage("");

    try {
      await deleteLecturePresentation({
        data: { lectureId: id },
      });

      const updatedLecture = await getLectureById({
        data: { id },
      });

      setLecture(updatedLecture);
      setPresentationMessage("Presentation removed.");
    } catch (error) {
      console.error("Presentation deletion failed:", error);

      setPresentationError(
        error instanceof Error
          ? error.message
          : "Could not remove the presentation.",
      );
    } finally {
      setIsDeletingPresentation(false);
    }
  };

  return (
    <Shell title="My Lectures">
      <Link
        to="/lectures"
        className="text-primary flex gap-2 items-center text-xs mb-6"
      >
        <ArrowLeft size={14} />
        My Lectures
      </Link>

      <div className="page-heading">
        <div>
          <span className="badge mb-3">
            {l.lecture_language} · Saved lecture
          </span>

          <h1>{l.title}</h1>

          <p className="sub">
            {new Date(l.created_at).toLocaleDateString()} ·{" "}
            {Math.floor(l.duration / 60)}:
            {String(l.duration % 60).padStart(2, "0")}
          </p>
        </div>

        <Button asChild variant="outline">
          <Link to="/notes">
            <Sparkles />
            View AI Notes
          </Link>
        </Button>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-secondary p-3">
            <FileText className="h-5 w-5 text-primary" />
          </div>

          <div className="flex-1">
            <h2 className="font-semibold text-foreground">
              Lecture Presentation
            </h2>
            <p className="text-sm text-muted-foreground">
              Upload slides to improve AI-generated practice questions.
            </p>
          </div>
        </div>

        {l.presentation_name ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3">
            <FileCheck className="h-5 w-5 shrink-0 text-primary" />

            <span className="min-w-0 flex-1 break-all text-sm text-foreground">
              {l.presentation_name}
            </span>

            <Button
              variant="outline"
              size="sm"
              onClick={handlePresentationDelete}
              disabled={
                isDeletingPresentation || isUploadingPresentation
              }
            >
              {isDeletingPresentation ? "Removing..." : "Remove"}
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border-strong bg-card p-5 text-center">
            <FileUp className="mx-auto mb-2 h-7 w-7 text-primary" />

            <p className="mb-1 text-sm font-medium text-foreground">
              No presentation uploaded yet
            </p>

            <p className="mb-4 text-xs text-muted-foreground">
              PDF, PPT, or PPTX · Maximum 20 MB
            </p>

            <input
              ref={presentationFileInputRef}
              type="file"
              accept=".pdf,.ppt,.pptx"
              className="hidden"
              onChange={handlePresentationUpload}
            />

            <Button
              onClick={() => presentationFileInputRef.current?.click()}
              disabled={isUploadingPresentation}
            >
              <FileUp className="mr-2 h-4 w-4" />
              {isUploadingPresentation
                ? "Uploading and processing..."
                : "Upload presentation"}
            </Button>
          </div>
        )}

        {isUploadingPresentation && (
          <p className="text-sm text-muted-foreground">
            Uploading your file and extracting presentation text. This may
            take a moment.
          </p>
        )}

        {presentationError && (
          <p className="text-sm text-red-600" role="alert">
            {presentationError}
          </p>
        )}

        {presentationMessage && (
          <p className="text-sm text-green-700" role="status">
            {presentationMessage}
          </p>
        )}
      </section>

      <div className="two-columns">
        <section className="panel notes-body">
          <div className="panel-title">
            <h2>Lecture transcript</h2>
            {l.transcript && (
              <Link
                className="text-primary text-sm underline"
                to="/lecture-recovery"
                search={{ lecture: id }}
              >
                Explain a difficult part
              </Link>
            )}
          </div>

          {l.transcript ? (
            <>
              <div
                className="mt-5 whitespace-pre-wrap"
                onMouseUp={(event) => {
                  const selection = window.getSelection();
                  const text = selection?.toString().trim() ?? "";

                  if (
                    text &&
                    event.currentTarget.contains(
                      selection?.anchorNode ?? null,
                    )
                  ) {
                    setSelectedText(text);
                    setSelectedTermPreview(null);
                    setSelectionError("");
                  }
                }}
              >
                {l.transcript}
              </div>

              {selectedText && (
                <div className="mt-5 rounded-lg border p-4">
                  <p className="text-sm font-medium">Selected text:</p>
                  <p className="text-sm mt-2">{selectedText}</p>

                  <div className="flex flex-wrap gap-2 mt-4">
                    <Button
                      size="sm"
                      disabled={isAnalyzingSelection}
                      onClick={() => void handleAnalyzeSelection()}
                    >
                      {isAnalyzingSelection
                        ? "Analyzing..."
                        : "Analyze Selected Text"}
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedText("");
                        setSelectedTermPreview(null);
                        setSelectionError("");
                      }}
                    >
                      Clear
                    </Button>
                  </div>

                  {selectionError && (
                    <p className="text-sm text-red-500 mt-3">
                      {selectionError}
                    </p>
                  )}
                </div>
              )}

              {selectedTermPreview && (
                <div className="mt-5 rounded-lg border p-4">
                  <h3 className="font-semibold">
                    {selectedTermPreview.term}
                  </h3>

                  <p className="text-sm text-primary mt-2">
                    {selectedTermPreview.translation}
                  </p>

                  <p className="text-sm mt-3">
                    {selectedTermPreview.definition}
                  </p>

                  <p className="text-sm text-muted-foreground mt-2">
                    <strong>In this lecture:</strong>{" "}
                    {selectedTermPreview.context}
                  </p>

                  <Button
                    size="sm"
                    className="mt-4"
                    onClick={async () => {
                      const alreadyExists = savedAcademicTerms.some(
                        (item) =>
                          item.term.toLowerCase() ===
                          selectedTermPreview.term.toLowerCase(),
                      );

                      if (alreadyExists) {
                        setSelectionError(
                          "This term is already in Academic Terms.",
                        );
                        return;
                      }

                      const success = await handleUpdateTerms([
                        ...savedAcademicTerms,
                        selectedTermPreview,
                      ]);

                      if (success) {
                        setSelectedText("");
                        setSelectedTermPreview(null);
                        setSelectionError("");
                      }
                    }}
                  >
                    Add to Academic Terms
                  </Button>
                </div>
              )}
            </>
          ) : (
            <p className="sub mt-5">
              No transcript is available for this lecture.
            </p>
          )}
        </section>

        <section className="panel">
          <h2>Academic Terms</h2>

          {termMessage && (
            <p className="text-sm mt-3 text-primary">{termMessage}</p>
          )}

          {savedAcademicTerms.length === 0 ? (
            <p className="sub mt-5">
              No academic terms were saved for this lecture.
            </p>
          ) : (
            <div className="flex flex-col mt-5">
              {savedAcademicTerms.map((item, index) => (
                <div
                  className="border-b py-5"
                  key={`${item.term}-${index}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{item.term}</h3>

                    {item.known && (
                      <span className="badge">Known</span>
                    )}
                  </div>

                  <p className="text-sm text-primary mt-1">
                    {item.translation}
                  </p>

                  <p className="sub text-sm mt-3">
                    {item.definition}
                  </p>

                  <p className="text-sm text-muted-foreground mt-2">
                    <strong>In this lecture:</strong> {item.context}
                  </p>

                  <div className="flex flex-wrap gap-2 mt-4">
                    {item.known ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isUpdatingTerms}
                        onClick={() =>
                          void handleUpdateTerms(
                            savedAcademicTerms.map((term, termIndex) =>
                              termIndex === index
                                ? { ...term, known: false }
                                : term,
                            ),
                          )
                        }
                      >
                        Restore
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isUpdatingTerms}
                        onClick={() =>
                          void handleUpdateTerms(
                            savedAcademicTerms.map((term, termIndex) =>
                              termIndex === index
                                ? { ...term, known: true }
                                : term,
                            ),
                          )
                        }
                      >
                        Mark as Known
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isUpdatingTerms}
                      onClick={() =>
                        void handleUpdateTerms(
                          savedAcademicTerms.filter(
                            (_, termIndex) => termIndex !== index,
                          ),
                        )
                      }
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {isUpdatingTerms && (
            <p className="text-sm text-muted-foreground mt-4">
              Saving changes...
            </p>
          )}
        </section>
      </div>
    </Shell>
  );
}
