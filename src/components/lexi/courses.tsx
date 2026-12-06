
import { useEffect, useState, type FormEvent } from "react";
import {
  BookOpen,
  Calculator,
  FlaskConical,
  Languages,
  Brain,
  Palette,
  BriefcaseBusiness,
  Plus,
  Pencil,
  Trash2,
  ArrowRight,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Shell } from "./shell";
import {
  getMyCourses,
  createCourse,
  updateCourse,
  deleteCourse,
  getMyLectures,
} from "@/lib/lectures.functions";

type Course = Awaited<ReturnType<typeof getMyCourses>>[number];

const courseIcons: Record<string, LucideIcon> = {
  "book-open": BookOpen,
  calculator: Calculator,
  "flask-conical": FlaskConical,
  languages: Languages,
  brain: Brain,
  palette: Palette,
  briefcase: BriefcaseBusiness,
};

const courseColors: Record<string, string> = {
  lavender: "bg-purple-100 text-purple-700",
  pink: "bg-pink-100 text-pink-700",
  peach: "bg-orange-100 text-orange-700",
  blue: "bg-sky-100 text-sky-700",
  green: "bg-emerald-100 text-emerald-700",
};

const colorOptions = [
  { value: "lavender", label: "Lavender" },
  { value: "pink", label: "Pink" },
  { value: "peach", label: "Peach" },
  { value: "blue", label: "Blue" },
  { value: "green", label: "Green" },
];

const iconOptions = [
  { value: "book-open", label: "Book" },
  { value: "calculator", label: "Calculator" },
  { value: "flask-conical", label: "Science" },
  { value: "languages", label: "Languages" },
  { value: "brain", label: "Brain" },
  { value: "palette", label: "Art" },
  { value: "briefcase", label: "Business" },
];

export function MyCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [lectures, setLectures] = useState<
    Awaited<ReturnType<typeof getMyLectures>>
  >([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [courseName, setCourseName] = useState("");
  const [courseColor, setCourseColor] = useState("lavender");
  const [courseIcon, setCourseIcon] = useState("book-open");
  const [isSaving, setIsSaving] = useState(false);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(
    null,
  );

  const loadData = async () => {
    try {
      setIsLoading(true);
      setLoadError("");

      const [courseResults, lectureResults] = await Promise.all([
        getMyCourses(),
        getMyLectures(),
      ]);

      setCourses(courseResults);
      setLectures(lectureResults);
    } catch (error) {
      console.error("Load courses error:", error);
      setLoadError("Could not load your courses. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const resetForm = () => {
    setCourseName("");
    setCourseColor("lavender");
    setCourseIcon("book-open");
    setEditingCourse(null);
    setIsFormOpen(false);
    setActionError("");
  };

  const openCreateForm = () => {
    setEditingCourse(null);
    setCourseName("");
    setCourseColor("lavender");
    setCourseIcon("book-open");
    setActionError("");
    setIsFormOpen(true);
  };

  const openEditForm = (course: Course) => {
    setEditingCourse(course);
    setCourseName(course.name);
    setCourseColor(course.color);
    setCourseIcon(course.icon);
    setActionError("");
    setIsFormOpen(true);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!courseName.trim()) {
      setActionError("Please enter a course name.");
      return;
    }

    try {
      setIsSaving(true);
      setActionError("");

      if (editingCourse) {
        await updateCourse({
          data: {
            courseId: editingCourse.id,
            name: courseName,
            color: courseColor,
            icon: courseIcon,
          },
        });
      } else {
        await createCourse({
          data: {
            name: courseName,
            color: courseColor,
            icon: courseIcon,
          },
        });
      }

      resetForm();
      await loadData();
    } catch (error) {
      console.error("Save course error:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not save this course. Please try again.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCourse = async (course: Course) => {
    const lectureCount = lectures.filter(
      (lecture) => lecture.course_id === course.id,
    ).length;

    const confirmed = window.confirm(
      `Delete "${course.name}"? ${
        lectureCount > 0
          ? `${lectureCount} ${
              lectureCount === 1 ? "lecture will" : "lectures will"
            } be kept in My Lectures, but will no longer belong to this course.`
          : "This course has no saved lectures."
      }`,
    );

    if (!confirmed) return;

    try {
      setDeletingCourseId(course.id);
      setActionError("");

      await deleteCourse({
        data: { courseId: course.id },
      });

      setCourses((previous) =>
        previous.filter((item) => item.id !== course.id),
      );

      setLectures((previous) =>
        previous.map((lecture) =>
          lecture.course_id === course.id
            ? { ...lecture, course_id: null }
            : lecture,
        ),
      );
    } catch (error) {
      console.error("Delete course error:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not delete this course. Please try again.",
      );
    } finally {
      setDeletingCourseId(null);
    }
  };

  return (
    <Shell title="My Courses">
      <div className="page-heading">
        <div>
          <h1>My Courses</h1>
          <p className="sub">
            Keep your lectures organized, one course at a time.
          </p>
        </div>

        <Button onClick={openCreateForm}>
          <Plus />
          Create Course
        </Button>
      </div>

      {actionError && !isFormOpen && (
        <p className="text-sm text-destructive mt-3" role="alert">
          {actionError}
        </p>
      )}

      {isFormOpen && (
        <section className="panel mb-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2>{editingCourse ? "Edit Course" : "Create a Course"}</h2>
              <p className="sub text-sm mt-1">
                Give your course a name and choose its look.
              </p>
            </div>

            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={resetForm}
              aria-label="Close course form"
            >
              <X size={18} />
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5">
            <div className="field">
              <label htmlFor="course-name">Course name</label>
              <input
                id="course-name"
                placeholder="e.g. Business Statistics"
                value={courseName}
                onChange={(event) => setCourseName(event.target.value)}
                maxLength={80}
                autoFocus
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="course-color">Course color</label>
                <select
                  id="course-color"
                  value={courseColor}
                  onChange={(event) => setCourseColor(event.target.value)}
                >
                  {colorOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="course-icon">Course icon</label>
                <select
                  id="course-icon"
                  value={courseIcon}
                  onChange={(event) => setCourseIcon(event.target.value)}
                >
                  {iconOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {actionError && (
              <p className="text-sm text-destructive mb-3" role="alert">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? "Saving..."
                  : editingCourse
                    ? "Save Changes"
                    : "Create Course"}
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

      {isLoading ? (
        <p className="panel text-center">Loading your courses...</p>
      ) : loadError ? (
        <p className="panel text-center text-destructive">{loadError}</p>
      ) : courses.length === 0 ? (
        <section className="panel text-center py-12">
          <span className="icon-box mx-auto mb-4">
            <BookOpen />
          </span>
          <h2>No courses yet</h2>
          <p className="sub text-sm mt-2 max-w-md mx-auto">
            Create your first course to organize lectures by subject.
            Your saved lectures will stay safe until you add them to a course.
          </p>
          <Button className="mt-5" onClick={openCreateForm}>
            <Plus />
            Create Your First Course
          </Button>
        </section>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="sub text-sm">
              {courses.length} {courses.length === 1 ? "course" : "courses"}
            </p>
            <p className="sub text-sm">
              {lectures.length}{" "}
              {lectures.length === 1 ? "saved lecture" : "saved lectures"}
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => {
              const Icon = courseIcons[course.icon] ?? BookOpen;
              const colorClass =
                courseColors[course.color] ?? courseColors["lavender"];
              const lectureCount = lectures.filter(
                (lecture) => lecture.course_id === course.id,
              ).length;

              return (
                <article
                  key={course.id}
                  className="panel flex flex-col min-h-56"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`flex h-12 w-12 items-center justify-center rounded-2xl ${colorClass}`}
                    >
                      <Icon size={23} />
                    </span>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditForm(course)}
                        aria-label={`Edit ${course.name}`}
                        title="Edit course"
                      >
                        <Pencil size={16} />
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={deletingCourseId === course.id}
                        onClick={() => void handleDeleteCourse(course)}
                        aria-label={`Delete ${course.name}`}
                        title="Delete course"
                      >
                        {deletingCourseId === course.id ? (
                          "..."
                        ) : (
                          <Trash2 size={16} />
                        )}
                      </Button>
                    </div>
                  </div>

                  <h2 className="mt-5">{course.name}</h2>

                  <p className="sub text-sm mt-2">
                    {lectureCount}{" "}
                    {lectureCount === 1 ? "lecture" : "lectures"}
                  </p>

                  <div className="mt-auto pt-5">
                   <Link
  to="/courses/$courseId"
  params={{ courseId: course.id }}
  className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline"
>
  View course
  <ArrowRight size={15} />
</Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </Shell>
  );
}
