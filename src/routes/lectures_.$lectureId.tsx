import { createFileRoute } from "@tanstack/react-router";
import { LectureDetail } from "@/components/lexi/lectures";
import { lectures, pageHead } from "@/lib/sample-data";
export const Route = createFileRoute("/lectures_/$lectureId")({
  head: ({ params }) =>
    pageHead(
      lectures.find((l) => l.id === params.lectureId)?.title ?? "Lecture unavailable",
      "Review a sample lecture transcript and academic terms in Lexi Bridge.",
    ),
  component: Page,
});
function Page() {
  const { lectureId } = Route.useParams();
  return <LectureDetail id={lectureId} />;
}
