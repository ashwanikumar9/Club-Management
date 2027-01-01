import { Suspense } from "react";
import { CricketScorer } from "./score/CricketScorer";

/**
 * The public view: the scorer's own component with every control left out, whoever is looking. Somebody
 * who may score it gets a link across.
 */
export default function CricketMatchPage({ params }: PageProps<"/cricket/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <CricketScorer params={params} viewing />
    </Suspense>
  );
}
