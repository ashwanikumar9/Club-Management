import { Suspense } from "react";
import { JoinScoring } from "@/components/scorer/JoinScoring";

export default function JoinScoringPage({ params }: PageProps<"/khokho/[id]/join/[code]">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <JoinScoring params={params} collection="khokho" />
    </Suspense>
  );
}
