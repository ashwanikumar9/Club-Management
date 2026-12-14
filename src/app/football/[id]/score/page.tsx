import { Suspense } from "react";
import { FootballScorer } from "./FootballScorer";

export default function FootballScorePage({ params }: PageProps<"/football/[id]/score">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <FootballScorer params={params} />
    </Suspense>
  );
}
