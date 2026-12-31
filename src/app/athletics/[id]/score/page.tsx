import { Suspense } from "react";
import { AthleticsScorer } from "./AthleticsScorer";

export default function AthleticsScorePage({ params }: PageProps<"/athletics/[id]/score">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <AthleticsScorer params={params} />
    </Suspense>
  );
}
