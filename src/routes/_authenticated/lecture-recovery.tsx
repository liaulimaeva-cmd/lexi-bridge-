import { createFileRoute } from "@tanstack/react-router";
import { LectureRecovery } from "@/components/lexi/academic/recovery";
import { pageHead } from "@/lib/sample-data";

type RecoverySearch = { lecture?: string; segment?: number };

export const Route = createFileRoute("/_authenticated/lecture-recovery")({
  staticData: { sitemap: false },
  validateSearch: (search: Record<string, unknown>): RecoverySearch => {
    const lecture = search["lecture"];
    const segment = Number(search["segment"]);
    return {
      ...(typeof lecture === "string" && lecture ? { lecture } : {}),
      ...(search["segment"] !== undefined && Number.isInteger(segment) && segment >= 0 ? { segment } : {}),
    };
  },
  head: () =>
    pageHead(
      "Lecture Recovery",
      "Get missed or difficult lecture passages explained, translated and decoded from your saved transcripts.",
    ),
  component: Page,
});

function Page() {
  const { lecture, segment } = Route.useSearch();
  return <LectureRecovery {...(lecture ? { lectureId: lecture } : {})} {...(segment !== undefined ? { segment } : {})} />;
}
