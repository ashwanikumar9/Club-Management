import { Suspense } from "react";
import { KhoKhoScorer } from "./KhoKhoScorer";

export default function KhoKhoScorePage({ params }: PageProps<"/khokho/[id]/score">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <KhoKhoScorer params={params} />
    </Suspense>
  );
}
