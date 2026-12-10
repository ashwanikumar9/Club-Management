import { Suspense } from "react";
import { KabaddiScorer } from "./KabaddiScorer";

export default function KabaddiScorePage({ params }: PageProps<"/kabaddi/[id]/score">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KabaddiScorer params={params} />
    </Suspense>
  );
}
