import { Suspense } from "react";
import { KabaddiScorer } from "./score/KabaddiScorer";

/**
 * The public view. The same component: it already hides every control from someone without scoring
 * access, so a spectator sees the scoreboard and the commentary feed and nothing else.
 */
export default function KabaddiMatchPage({ params }: PageProps<"/kabaddi/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KabaddiScorer params={params} />
    </Suspense>
  );
}
