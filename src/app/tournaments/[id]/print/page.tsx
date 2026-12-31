import { Suspense } from "react";
import { PrintView } from "./PrintView";

export default function TournamentPrintPage({ params }: PageProps<"/tournaments/[id]/print">) {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <PrintView params={params} />
    </Suspense>
  );
}
