// The workspace menu: every existing screen keeps its address and has exactly one place here.
export type NavIcon =
  | "overview" | "courses" | "calendar" | "studio" | "live" | "lectures" | "notes" | "recovery" | "slides"
  | "library" | "dictionary" | "vocabulary" | "practice" | "concept" | "assignment"
  | "exam" | "lecturePractice" | "progress" | "settings" | "help";

export type NavPath =
  | "/dashboard" | "/courses" | "/calendar" | "/assignments" | "/live-lecture" | "/lectures" | "/notes"
  | "/lecture-recovery" | "/slide-connections" | "/dictionary" | "/vocabulary" | "/practice" | "/concept-map"
  | "/exam-preparation" | "/lecture-content-practice" | "/understanding" | "/settings" | "/help";

export type NavLink = { to: NavPath; label: string; icon: NavIcon };
export type NavEntry = NavLink | { id: string; label: string; icon: NavIcon; children: NavLink[] };
export type NavSection = { label: string; entries: NavEntry[] };

export const navigationSections: NavSection[] = [
  { label: "Main", entries: [{ to: "/dashboard", label: "Overview", icon: "overview" }] },
  {
    label: "Learn",
    entries: [
      {
        id: "courses", label: "Courses", icon: "courses",
        children: [
          { to: "/courses", label: "My Courses", icon: "courses" },
          { to: "/calendar", label: "Calendar", icon: "calendar" },
          { to: "/assignments", label: "Assignment Decoder", icon: "assignment" },
        ],
      },
      {
        id: "studio", label: "Lecture Studio", icon: "studio",
        children: [
          { to: "/live-lecture", label: "Live Lecture", icon: "live" },
          { to: "/lectures", label: "Saved Lectures", icon: "lectures" },
          { to: "/notes", label: "AI Notes", icon: "notes" },
          { to: "/lecture-recovery", label: "Lecture Recovery", icon: "recovery" },
          { to: "/slide-connections", label: "Slide Connections", icon: "slides" },
        ],
      },
      {
        id: "library", label: "Study Library", icon: "library",
        children: [
          { to: "/dictionary", label: "Academic Dictionary", icon: "dictionary" },
          { to: "/vocabulary", label: "My Vocabulary", icon: "vocabulary" },
          { to: "/practice", label: "Vocabulary Practice", icon: "practice" },
          { to: "/concept-map", label: "Concept Map", icon: "concept" },
        ],
      },
    ],
  },
  {
    label: "Practice",
    entries: [
      {
        id: "exam", label: "Exam Preparation", icon: "exam",
        children: [
          { to: "/exam-preparation", label: "Mock Exams", icon: "exam" },
          { to: "/lecture-content-practice", label: "Lecture Practice", icon: "lecturePractice" },
        ],
      },
      { to: "/understanding", label: "Learning Progress", icon: "progress" },
    ],
  },
  {
    label: "Other",
    entries: [
      { to: "/settings", label: "Settings", icon: "settings" },
      { to: "/help", label: "Help & Support", icon: "help" },
    ],
  },
];

export function isActivePath(path: string, to: string): boolean {
  return path === to || path.startsWith(`${to}/`);
}

export function allNavLinks(): NavLink[] {
  return navigationSections.flatMap((section) =>
    section.entries.flatMap((entry) => ("children" in entry ? entry.children : [entry])),
  );
}

/** The group that contains the current page, so it opens automatically. */
export function activeGroupId(path: string): string | null {
  for (const section of navigationSections) {
    for (const entry of section.entries) {
      if ("children" in entry && entry.children.some((child) => isActivePath(path, child.to))) return entry.id;
    }
  }
  return null;
}
