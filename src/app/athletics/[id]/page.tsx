import { Suspense } from "react";
import { AthleticsScorer } from "./score/AthleticsScorer";

/** The public view: the same component, with every control hidden from a spectator. */
export default function AthleticsEventPage({ params }: PageProps<"/athletics/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <AthleticsScorer params={params} />
    </Suspense>
  );
}
