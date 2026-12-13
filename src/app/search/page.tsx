import { Suspense } from "react";
import { SearchPanel } from "./SearchPanel";

export const metadata = {
  title: "Search · Rally Scorer",
  description: "Find a player, team, tournament, sports meet or match.",
};

export default function SearchPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <SearchPanel />
    </Suspense>
  );
}
