import { Suspense } from "react";
import { KhoKhoScorer } from "./score/KhoKhoScorer";

/**
 * The public view. The same component: it already hides every control from someone without scoring
 * access, so a spectator sees the scoreboard, the turn and the commentary feed and nothing else.
 */
export default function KhoKhoMatchPage({ params }: PageProps<"/khokho/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KhoKhoScorer params={params} />
    </Suspense>
  );
}
