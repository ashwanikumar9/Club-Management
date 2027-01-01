import { Suspense } from "react";
import { FootballScorer } from "./score/FootballScorer";

/**
 * The public view: the scorer's own component with every control left out, whoever is looking. Somebody
 * who may score it gets a link across.
 */
export default function FootballMatchPage({ params }: PageProps<"/football/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <FootballScorer params={params} viewing />
    </Suspense>
  );
}
