import { describe, expect, it } from "vitest";
import { buildOverview, nextStep, type OverviewInput } from "@/lib/overview";
import { activeGroupId, allNavLinks, navigationSections } from "@/lib/navigation";

const empty: OverviewInput = {
  courses: [], lectures: [], presentations: [], progress: [], practiceSessions: [], examSessions: [], assignments: [], dictionaryCount: 0,
};

const sample: OverviewInput = {
  courses: [{ id: "c1", name: "Economics", created_at: "2026-01-01T00:00:00Z" }, { id: "c2", name: "History", created_at: "2026-01-02T00:00:00Z" }],
  lectures: [
    { id: "l1", title: "Supply and demand", course_id: "c1", created_at: "2026-02-01T00:00:00Z", duration: 1800, termCount: 4 },
    { id: "l2", title: "Elasticity", course_id: "c1", created_at: "2026-02-03T00:00:00Z", duration: 1800, termCount: 6 },
    { id: "l3", title: "Unsorted lecture", course_id: null, created_at: "2026-02-05T00:00:00Z", duration: null, termCount: 0 },
  ],
  presentations: [{ id: "p1", course_id: "c1", lecture_id: null }, { id: "p2", course_id: null, lecture_id: "l2" }],
  progress: [
    { lecture_id: "l1", attempts: 10, correct_answers: 9, needs_review: false, updated_at: "2026-02-02T00:00:00Z" },
    { lecture_id: "l2", attempts: 10, correct_answers: 3, needs_review: true, updated_at: "2026-02-04T00:00:00Z" },
  ],
  practiceSessions: [{ id: "s1", lecture_id: "l2", course_id: null, total_questions: 5, correct_answers: 1, created_at: "2026-02-06T00:00:00Z" }],
  examSessions: [
    { id: "e1", course_id: "c1", topic: "Midterm", lecture_ids: ["l1", "l2"], total_questions: 10, correct_answers: 6, created_at: "2026-02-07T00:00:00Z" },
    { id: "e2", course_id: "c1", topic: null, lecture_ids: ["l1"], total_questions: 10, correct_answers: 8, created_at: "2026-02-08T00:00:00Z" },
  ],
  assignments: [{ id: "a1", title: "Essay brief", created_at: "2026-02-09T00:00:00Z" }],
  dictionaryCount: 7,
};

describe("Overview", () => {
  it("shows zeros and no invented activity for a new student", () => {
    const overview = buildOverview(empty);
    expect(overview.totals).toEqual({ courses: 0, lectures: 0, terms: 0, dictionary: 0, recordedHours: 0 });
    expect(overview.activity).toEqual([]);
    expect(overview.exams).toEqual({ taken: 0, averageScore: null, lastScore: null });
    expect(overview.vocabulary.accuracy).toBeNull();
    expect(nextStep(overview).to).toBe("/live-lecture");
  });

  it("computes totals, topic statuses and course progress from real answers", () => {
    const overview = buildOverview(sample);
    expect(overview.totals).toEqual({ courses: 2, lectures: 3, terms: 10, dictionary: 7, recordedHours: 1 });
    // l1: 17/20 = 85% strong; l2: 4/15 = 27% weak; l3 untested.
    expect(overview.topics).toEqual({ strong: 1, developing: 0, weak: 1, untested: 1 });
    expect(overview.focusTopics.map((topic) => topic.title)).toEqual(["Elasticity"]);
    expect(overview.strongTopics[0]).toMatchObject({ title: "Supply and demand", accuracy: 85 });
    const economics = overview.courses.find((course) => course.id === "c1");
    expect(economics).toMatchObject({ lectureCount: 2, materialCount: 2, accuracy: 60 });
    expect(overview.courses.find((course) => course.id === "c2")).toMatchObject({ lectureCount: 0, accuracy: null, lastActivity: null });
  });

  it("reports exam performance and newest activity first", () => {
    const overview = buildOverview(sample);
    expect(overview.exams).toEqual({ taken: 2, averageScore: 70, lastScore: 80 });
    expect(overview.activity[0]).toMatchObject({ kind: "assignment", title: "Essay brief" });
    expect(overview.activity.length).toBeLessThanOrEqual(6);
    expect(overview.latestLecture?.id).toBe("l3");
  });

  it("suggests reviewing missed terms before anything else", () => {
    const step = nextStep(buildOverview(sample));
    expect(step.to).toBe("/practice");
    expect(step.title).toBe("Review 1 term you missed");
  });
});

describe("Navigation", () => {
  it("keeps every existing screen reachable exactly once", () => {
    const links = allNavLinks().map((link) => link.to);
    expect(new Set(links).size).toBe(links.length);
    expect([...links].sort()).toEqual([
      "/assignments", "/calendar", "/concept-map", "/courses", "/dashboard", "/dictionary", "/exam-preparation", "/help",
      "/lecture-content-practice", "/lecture-recovery", "/lectures", "/live-lecture", "/notes", "/practice", "/settings",
      "/slide-connections", "/understanding", "/vocabulary",
    ]);
  });

  it("uses the simplified sections", () => {
    expect(navigationSections.map((section) => section.label)).toEqual(["Main", "Learn", "Practice", "Other"]);
    const topLevel = navigationSections.reduce((count, section) => count + section.entries.length, 0);
    expect(topLevel).toBe(8);
  });

  it("opens the group of the current page, including detail pages", () => {
    expect(activeGroupId("/lectures/abc")).toBe("studio");
    expect(activeGroupId("/dictionary")).toBe("library");
    expect(activeGroupId("/courses/abc")).toBe("courses");
    expect(activeGroupId("/dashboard")).toBeNull();
  });
});
