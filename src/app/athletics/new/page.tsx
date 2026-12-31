import { Suspense } from "react";
import { NewAthleticsForm } from "./NewAthleticsForm";

export const metadata = { title: "New athletics event · Khelfolio" };

export default function NewAthleticsPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <NewAthleticsForm />
    </Suspense>
  );
}
