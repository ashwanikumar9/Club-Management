import { Suspense } from "react";
import { CricketScorer } from "./CricketScorer";

export default function CricketScorePage({ params }: PageProps<"/cricket/[id]/score">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <CricketScorer params={params} />
    </Suspense>
  );
}
