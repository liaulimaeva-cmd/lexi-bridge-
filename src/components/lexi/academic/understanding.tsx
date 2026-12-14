import { continueAfterPause } from "@/lib/ai-pause";
import { AiProgress, ErrorState, LoadingState } from "../states";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell } from "../shell";
import { AskLexiButton } from "../ask-lexi";
import { getUnderstandingAnalysis } from "@/lib/academic.functions";
import type { UnderstandingStatus, UnderstandingTopic } from "@/lib/academic-tools";

const labels: Record<UnderstandingStatus, string> = {
  strong: "Strong", developing: "Developing", weak: "Needs study", untested: "Not tested yet",
};
const order: UnderstandingStatus[] = ["strong", "developing", "weak", "untested"];

export function UnderstandingTopicCard({ topic }: { topic: UnderstandingTopic }) {
  return (
    <article className={`panel gap-card gap-${topic.status}`}>
      <div className="flex flex-wrap justify-between gap-3 items-start">
        <h3 className="min-w-0 break-words">{topic.name}</h3>
        <span className={`gap-badge gap-${topic.status}`}>{labels[topic.status]}</span>
      </div>
      {topic.score === null ? (
        <p className="small mt-3">No answers recorded yet</p>
      ) : (
        <div className="mt-3">
          <div className="flex justify-between small mb-1"><span>{topic.correct} of {topic.attempts} correct</span><span>{topic.score}%</span></div>
          <div className="progress-track" role="img" aria-label={`${topic.score}% correct`}><div className="gap-fill" style={{ width: `${topic.score}%` }} /></div>
        </div>
      )}
      <p className="mt-4 text-sm leading-relaxed">{topic.explanation}</p>
      <p className="mt-2 text-sm leading-relaxed"><b>Next step:</b> {topic.recommendation}</p>
      {topic.relatedTerms.length > 0 && <p className="small mt-3">Terms to review: {topic.relatedTerms.join(", ")}</p>}
      <div className="flex flex-wrap gap-2 mt-4">
        {topic.lectureIds.slice(0, 3).map((id, index) => (
          <Button asChild size="sm" variant="outline" key={id}>
            <Link to="/lectures/$lectureId" params={{ lectureId: id }}>{topic.lectureIds.length > 1 ? `Open lecture ${index + 1}` : "Open lecture & notes"}</Link>
          </Button>
        ))}
        <AskLexiButton label="Ask Lexi to explain" quote={topic.name} context={{ kind: "gaps", topic: topic.name, details: [
          { label: "Topic the student is studying", text: topic.name },
          { label: "Result so far", text: topic.score === null ? "Not tested yet" : `${topic.correct} of ${topic.attempts} answers correct (${topic.score}%)` },
          ...(topic.explanation ? [{ label: "What the analysis says", text: topic.explanation }] : []),
          ...(topic.recommendation ? [{ label: "Recommended next step", text: topic.recommendation }] : []),
          ...(topic.relatedTerms.length ? [{ label: "Terms to review", text: topic.relatedTerms.join(", ") }] : []),
        ] }} />
        {topic.lectureIds[0] && (
          <Button asChild size="sm" variant="outline"><Link to="/lecture-recovery" search={{ lecture: topic.lectureIds[0] }}>Lecture Recovery</Link></Button>
        )}
        <Button asChild size="sm" variant="ghost"><Link to="/lecture-content-practice">Practise</Link></Button>
      </div>
    </article>
  );
}

export function Understanding() {
  const analyse = useServerFn(getUnderstandingAnalysis);
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ["understanding"], retry: false, queryFn: () => continueAfterPause(() => analyse({ data: { refresh: false } }), { label: "Understanding Gaps" }) });
  const refresh = useMutation({
    mutationFn: () => continueAfterPause(() => analyse({ data: { refresh: true } }), { label: "Understanding Gaps" }),
    onSuccess: (result) => queryClient.setQueryData(["understanding"], result),
  });
  const analysis = query.data?.analysis;
  const topics = analysis?.topics ?? [];
  const counts = Object.fromEntries(order.map((status) => [status, topics.filter((topic) => topic.status === status).length])) as Record<UnderstandingStatus, number>;

  return (
    <Shell title="Learning Progress">
      <div className="page-heading">
        <div>
          <h1>Where you stand</h1>
          <p className="sub">Based only on your real practice and mock exam answers — never on what you have merely opened.</p>
        </div>
        <Button variant="outline" disabled={refresh.isPending || query.isPending} onClick={() => refresh.mutate()}>
          <RefreshCw size={16} /> {refresh.isPending ? "Updating..." : "Update analysis"}
        </Button>
      </div>

      {query.isPending ? (
        <div className="panel"><AiProgress active label="Analysing your practice and exam answers" /><LoadingState label="Analysing your results..." /></div>
      ) : query.isError ? (
        <ErrorState message={query.error instanceof Error && query.error.message ? query.error.message : "Could not analyse your results. Please try again."} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : topics.length === 0 ? (
        <div className="panel text-center">
          <Target size={28} className="mx-auto mb-3" />
          <h3>Nothing to analyse yet</h3>
          <p className="sub text-sm">{analysis?.overview}</p>
        </div>
      ) : (
        <>
          <AiProgress active={refresh.isPending} label="Updating your understanding analysis" />
          {refresh.isError && <ErrorState message={`${refresh.error instanceof Error && refresh.error.message ? refresh.error.message : "Could not update the analysis."} Showing the last result.`} onRetry={() => refresh.mutate()} />}
          <section className="panel mb-6">
            <div className="gap-overview" role="img" aria-label={order.map((status) => `${labels[status]}: ${counts[status]}`).join(", ")}>
              {order.map((status) => counts[status] > 0 && <span key={status} className={`gap-${status}`} style={{ flexGrow: counts[status] }} />)}
            </div>
            <div className="gap-legend">
              {order.map((status) => (
                <div key={status}><span className={`gap-dot gap-${status}`} /><b>{counts[status]}</b> <span className="small">{labels[status]}</span></div>
              ))}
            </div>
            <p className="mt-4 leading-relaxed">{analysis?.overview}</p>
            <p className="small mt-2">
              {analysis?.aiGenerated ? "Advice written by AI from your results." : "Summary calculated from your results."}
              {query.data?.reused ? " Reused from your last analysis because nothing has changed." : ""}
            </p>
          </section>
          <div className="vocabulary-grid">
            {topics.map((topic) => <UnderstandingTopicCard key={topic.name} topic={topic} />)}
          </div>
        </>
      )}
    </Shell>
  );
}
