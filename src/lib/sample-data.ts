export const lectures = [
  {
    id: "economics",
    title: "Introduction to Microeconomics",
    course: "ECON 101 · Professor James Park",
    date: "Nov 20, 2026",
    duration: "45 min",
    language: "English",
    terms: 12,
    subject: "economics",
  },
  {
    id: "psychology",
    title: "Cognitive Psychology: Memory & Learning",
    course: "PSYC 201 · Professor Sarah Kim",
    date: "Nov 19, 2026",
    duration: "52 min",
    language: "English",
    terms: 18,
    subject: "psychology",
  },
  {
    id: "business",
    title: "경영학 원론 · Principles of Management",
    course: "BUS 101 · Professor Lee Min-ji",
    date: "Nov 18, 2026",
    duration: "38 min",
    language: "Korean",
    terms: 15,
    subject: "business",
  },
];
export const vocabulary = [
  {
    term: "Opportunity cost",
    translation: "기회비용",
    definition: "The value of the next-best alternative you give up when making a choice.",
    example:
      "The opportunity cost of attending university includes the income you could have earned.",
    category: "Economics",
  },
  {
    term: "Elasticity",
    translation: "탄력성",
    definition: "How much one variable responds to a change in another variable.",
    example: "Price elasticity measures how demand changes when prices increase.",
    category: "Economics",
  },
  {
    term: "Cognitive bias",
    translation: "인지 편향",
    definition: "A systematic pattern of deviation from rational judgment.",
    example:
      "Confirmation bias is a cognitive bias that favors information supporting our beliefs.",
    category: "Psychology",
  },
  {
    term: "Working memory",
    translation: "작업 기억",
    definition: "The system that temporarily holds information for immediate use.",
    example: "Taking notes reduces the demands on your working memory.",
    category: "Psychology",
  },
  {
    term: "Organizational culture",
    translation: "조직 문화",
    definition: "The shared values and behaviors that shape an organization.",
    example: "A collaborative organizational culture encourages teamwork.",
    category: "Business",
  },
  {
    term: "Scarcity",
    translation: "희소성",
    definition: "The gap between limited resources and unlimited wants.",
    example: "Scarcity forces individuals to make choices about how to use their resources.",
    category: "Economics",
  },
];
export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · Lexi Bridge` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · Lexi Bridge` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
