import { Suspense } from "react";
import { FootballScorer } from "./score/FootballScorer";

/**
 * The public view. The same component: it hides every control from someone without scoring access,
 * so a spectator sees the scoreboard, the result and the commentary feed and nothing else.
 */
export default function FootballMatchPage({ params }: PageProps<"/football/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <FootballScorer params={params} />
    </Suspense>
  );
}
