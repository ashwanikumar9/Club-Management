import { Suspense } from "react";
import { AthleticsScorer } from "./score/AthleticsScorer";

/**
 * The public view: the scorer's own component with every control left out, whoever is looking. Somebody
 * who may score it gets a link across.
 */
export default function AthleticsEventPage({ params }: PageProps<"/athletics/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <AthleticsScorer params={params} viewing />
    </Suspense>
  );
}
