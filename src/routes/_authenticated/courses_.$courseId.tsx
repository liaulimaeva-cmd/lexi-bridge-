import { isShortLimit } from "@/lib/exam-pipeline";
import { continueAfterPause } from "@/lib/ai-pause";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  BookOpen,
  FileText,
  ArrowLeft,
  ExternalLink,
  Trash2,
  FileUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "@/components/lexi/shell";
import { pageHead } from "@/lib/sample-data";
import {
  getMyCourseById,
  getMyCourseLectures,
  getMyCoursePresentations,
  getPresentationUrl,
  uploadPresentation,
  deletePresentation,
} from "@/lib/lectures.functions";
import { supabase } from "@/integrations/supabase/client";
import { presentationError as validatePresentation, isDuplicatePresentation } from "@/lib/learning-tools";
import { uploadPresentationBytes } from "@/lib/presentation-upload"; 

type Course = Awaited<ReturnType<typeof getMyCourseById>>;
type CourseLecture =
  Awaited<ReturnType<typeof getMyCourseLectures>>[number];
type CoursePresentation =
  Awaited<ReturnType<typeof getMyCoursePresentations>>[number];

export const Route = createFileRoute("/_authenticated/courses_/$courseId")({
  staticData: { sitemap: false },
  head: () =>
    pageHead("Course", "View your course lectures and presentations."),
  component: CoursePage,
});

function CoursePage() {
  const { courseId } = Route.useParams();

  const [course, setCourse] = useState<Course | null>(null);
  const [lectures, setLectures] = useState<CourseLecture[]>([]);
  const [presentations, setPresentations] = useState<CoursePresentation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
const presentationInputRef = useRef<HTMLInputElement>(null);
const [isUploading, setIsUploading] = useState(false);
const [deletingPresentationId, setDeletingPresentationId] = useState<
  string | null
>(null);
const [presentationError, setPresentationError] = useState("");
  const [uploadStatuses, setUploadStatuses] = useState<{ name: string; progress: number; status: string; error?: string }[]>([]);
  useEffect(() => {
    const loadCourse = async () => {
      try {
        setIsLoading(true);
        setError("");

        const [courseData, lectureData, presentationData] =
          await Promise.all([
            getMyCourseById({ data: { courseId } }),
            getMyCourseLectures({ data: { courseId } }),
            getMyCoursePresentations({ data: { courseId } }),
          ]);

        setCourse(courseData);
        setLectures(lectureData);
        setPresentations(presentationData);
      } catch (err) {
        console.error("Failed to load course:", err);
        setError(
          err instanceof Error
            ? err.message
            : "Could not load this course.",
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadCourse();
  }, [courseId]);

  const handleOpenPresentation = async (presentationId: string) => {
    const newTab = window.open("about:blank", "_blank");

    if (!newTab) {
      setError("Please allow pop-ups to open presentations.");
      return;
    }

    try {
      const result = await getPresentationUrl({
        data: { presentationId },
      });

      newTab.location.href = result.url;
    } catch (err) {
      newTab.close();
      setError(
        err instanceof Error
          ? err.message
          : "Could not open the presentation.",
      );
    }
  };

const handlePresentationUpload = async (
  event: ChangeEvent<HTMLInputElement>,
) => {
  const files: File[] = Array.from(event.target.files ?? []);
  event.target.value = "";

  if (files.length === 0) return;

  setPresentationError("");

  const validFiles: { file: File; index: number }[] = [];
  const errors: string[] = [];
  const seen: { file_name: string; file_size: number | null }[] = [...presentations];
  const statuses = files.map((file, index) => {
    const invalid = validatePresentation(file);
    const duplicate = isDuplicatePresentation(file, seen);
    if (invalid || duplicate) {
      const message = invalid || "Already uploaded, or repeated in this selection.";
      errors.push(`${file.name}: ${message}`);
      return { name: file.name, progress: 0, status: duplicate ? "Skipped duplicate" : "Failed", error: message };
    }
    seen.push({ file_name: file.name, file_size: file.size });
    validFiles.push({ file, index });
    return { name: file.name, progress: 0, status: "Queued" };
  });
  setUploadStatuses(statuses);
  const updateStatus = (index: number, patch: Partial<(typeof statuses)[number]>) => setUploadStatuses((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  if (validFiles.length === 0) { setPresentationError(errors.join("\n")); return; }

  try {
    setIsUploading(true);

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

    for (const { file, index } of validFiles) {
      let uploadedPath: string | null = null;
      try {
        updateStatus(index, { status: "Uploading" });
        const extension = file.name.split(".").pop()?.toLowerCase();

        if (!extension) continue;

        const safeFileName = file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "_",
        );

        const newPath = () => `${authData.user.id}/${courseId}/${crypto.randomUUID()}-${safeFileName}`;

        const mimeType =
          file.type || mimeTypes[extension] || "application/octet-stream";

        // Upload once; a temporary Gemini limit repeats only processing of this stored object.
const storagePath = newPath();
await uploadPresentationBytes(storagePath, file, mimeType, (progress) => updateStatus(index, { progress }));
        uploadedPath = storagePath;
        updateStatus(index, { status: "Processing", progress: 100 });

        await continueAfterPause(async () => {
        await uploadPresentation({
          data: {
            storagePath,
            fileName: file.name,
            mimeType,
            fileSize: file.size,
            courseId,
          },
        });
}, { label: `Reading ${file.name}` });

        successfulUploads++;
        updateStatus(index, { status: "Complete", progress: 100 });
      } catch (error) {
        updateStatus(index, { status: "Failed", error: error instanceof Error ? error.message : "Upload failed." });
        if (uploadedPath && !isShortLimit(error instanceof Error ? error.message : "")) await supabase.storage.from("lecture-presentations").remove([uploadedPath]);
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
      const updatedPresentations = await getMyCoursePresentations({
        data: { courseId },
      });

      setPresentations(updatedPresentations);
    }

    if (errors.length > 0) {
      setPresentationError(
        `Uploaded ${successfulUploads} of ${files.length} file(s).\n${errors.join("\n")}`,
      );
    }
  } catch (error) {
    console.error("Presentation upload failed:", error);

    setPresentationError(
      error instanceof Error
        ? error.message
        : "Could not upload presentations.",
    );
  } finally {
    setIsUploading(false);
  }
};


const handleDeletePresentation = async (presentationId: string) => {
  const confirmed = window.confirm(
    "Are you sure you want to delete this presentation?",
  );

  if (!confirmed) return;

  try {
    setDeletingPresentationId(presentationId);
    setPresentationError("");

    await deletePresentation({
      data: { presentationId },
    });

    setPresentations((previous) =>
      previous.filter((item) => item.id !== presentationId),
    );
  } catch (error) {
    console.error("Delete presentation error:", error);

    setPresentationError(
      error instanceof Error
        ? error.message
        : "Could not delete this presentation.",
    );
  } finally {
    setDeletingPresentationId(null);
  }
};


  if (isLoading) {
    return (
      <Shell title="Course">
        <div className="panel text-center py-12">
          Loading your course...
        </div>
      </Shell>
    );
  }

  if (error || !course) {
    return (
      <Shell title="Course">
        <div className="panel text-center py-12">
          <p className="text-destructive">
            {error || "Course not found."}
          </p>
          <Link to="/courses" className="mt-4 inline-block">
            Back to My Courses
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title={course.name}>
      <div className="space-y-6">
        <div>
          <Link
            to="/courses"
            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft size={16} />
            Back to My Courses
          </Link>

          <div className="mt-5">
            <h1>{course.name}</h1>
            <p className="sub mt-2">
              Your course workspace
            </p>
          </div>
        </div>

        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="panel">
            <div className="flex items-center gap-3">
              <BookOpen className="text-primary" size={22} />
              <div>
                <p className="text-2xl font-semibold">
                  {lectures.length}
                </p>
                <p className="sub text-sm">Saved lectures</p>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="flex items-center gap-3">
              <FileText className="text-primary" size={22} />
              <div>
                <p className="text-2xl font-semibold">
                  {presentations.length}
                </p>
                <p className="sub text-sm">Presentations</p>
              </div>
            </div>
          </div>
        </div>

        <section className="panel">
          <h2>Course Lectures</h2>
          {lectures.length === 0 ? (
            <p className="sub mt-4 text-sm">
              No lectures have been added to this course yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {lectures.map((lecture) => (
                <div
                  key={lecture.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">
                      {lecture.title}
                    </p>
                    <p className="sub mt-1 text-xs">
                      {lecture.lecture_language} ·{" "}
                      {new Date(lecture.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <Button asChild variant="outline" size="sm">
                    <Link
                      to="/lectures/$lectureId"
                      params={{ lectureId: lecture.id }}
                    >
                      Open
                    </Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        
<section className="panel">
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2>Course Presentations</h2>
      <p className="sub mt-1 text-sm">
        Upload and manage your course materials.
      </p>
    </div>

    <div className="flex items-center gap-3">
      <span className="sub text-sm">
        {presentations.length} total
      </span>

      <input
        ref={presentationInputRef}
        type="file"
        accept=".pdf,.ppt,.pptx"
        multiple
        className="hidden"
        onChange={handlePresentationUpload}
      />

      <Button
        type="button"
        size="sm"
        disabled={isUploading}
        onClick={() => presentationInputRef.current?.click()}
      >
        <FileUp size={16} />
        {isUploading ? "Uploading..." : "Upload Presentations"}
      </Button>
    </div>
  </div>

  {uploadStatuses.length > 0 && <div className="mt-4" aria-live="polite">{uploadStatuses.map((item, index) => <div className="upload-status" key={index}><div className="flex flex-wrap justify-between gap-2 text-sm"><span className="break-all">{item.name}</span><span>{item.status}{item.status === "Uploading" ? ` · ${item.progress}%` : ""}</span></div><progress value={item.progress} max={100} aria-label={`${item.name} upload progress`} />{item.error && <p className="text-destructive text-xs mt-1">{item.error}</p>}</div>)}</div>}

  {presentationError && (
    <p
      className="mt-3 whitespace-pre-line text-sm text-destructive"
      role="alert"
    >
      {presentationError}
    </p>
  )}


          {presentations.length === 0 ? (
            <p className="sub mt-4 text-sm">
              No presentations have been uploaded to this course yet.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {presentations.map((presentation) => (
                <div
                  key={presentation.id}
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileText
                      className="shrink-0 text-primary"
                      size={20}
                    />
                    <span className="break-all text-sm text-foreground">
                      {presentation.file_name}
                    </span>
                  </div>

                 
<div className="flex shrink-0 items-center gap-2">
  <Button
    type="button"
    variant="outline"
    size="sm"
    onClick={() => handleOpenPresentation(presentation.id)}
  >
    Open
    <ExternalLink size={14} />
  </Button>

  <Button
    type="button"
    variant="ghost"
    size="icon"
    disabled={deletingPresentationId === presentation.id}
    onClick={() => void handleDeletePresentation(presentation.id)}
    aria-label={`Delete ${presentation.file_name}`}
    title="Delete presentation"
  >
    {deletingPresentationId === presentation.id ? (
      "..."
    ) : (
      <Trash2 size={16} />
    )}
  </Button>
</div>

                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Shell>
  );
}