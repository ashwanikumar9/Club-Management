import { Suspense } from "react";
import { CricketScorer } from "./score/CricketScorer";

/**
 * The public view. The same component: it hides every control from someone without scoring access,
 * so a spectator sees the scoreboard, the card and the commentary and nothing else.
 */
export default function CricketMatchPage({ params }: PageProps<"/cricket/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <CricketScorer params={params} />
    </Suspense>
  );
}
