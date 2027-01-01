import { Suspense } from "react";
import { KabaddiScorer } from "./score/KabaddiScorer";

/**
 * The public view: the scorer's own component with every control left out, whoever is looking. Somebody
 * who may score it gets a link across.
 */
export default function KabaddiMatchPage({ params }: PageProps<"/kabaddi/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KabaddiScorer params={params} viewing />
    </Suspense>
  );
}
