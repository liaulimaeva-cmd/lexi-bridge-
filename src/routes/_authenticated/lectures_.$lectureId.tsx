import { createFileRoute } from "@tanstack/react-router";
import { LectureDetail } from "@/components/lexi/lectures";
import { pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/_authenticated/lectures_/$lectureId")({
  staticData: { sitemap: false },
  head: () => pageHead("Lecture Review", "Review your saved lecture transcript, academic terms and study notes."),
  component: Page,
});
function Page() {
  const { lectureId } = Route.useParams();
  return <LectureDetail id={lectureId} />;
}
