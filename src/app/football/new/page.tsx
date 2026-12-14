import { Suspense } from "react";
import { NewFootballForm } from "./NewFootballForm";

export const metadata = { title: "New football match · Khelfolio" };

export default function NewFootballPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <NewFootballForm />
    </Suspense>
  );
}
