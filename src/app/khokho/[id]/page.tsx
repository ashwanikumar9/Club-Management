import { Suspense } from "react";
import { KhoKhoScorer } from "./score/KhoKhoScorer";

/**
 * The public view: the scorer's own component with every control left out, whoever is looking. Somebody
 * who may score it gets a link across.
 */
export default function KhoKhoMatchPage({ params }: PageProps<"/khokho/[id]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KhoKhoScorer params={params} viewing />
    </Suspense>
  );
}
