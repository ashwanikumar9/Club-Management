import { Suspense } from "react";
import { NewCricketForm } from "./NewCricketForm";

export const metadata = { title: "New cricket match · Khelfolio" };

export default function NewCricketPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <NewCricketForm />
    </Suspense>
  );
}
