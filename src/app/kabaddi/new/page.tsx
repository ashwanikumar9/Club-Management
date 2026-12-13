import { Suspense } from "react";
import { NewKabaddiForm } from "./NewKabaddiForm";

export const metadata = { title: "New kabaddi match · Khelfolio" };

export default function NewKabaddiPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <NewKabaddiForm />
    </Suspense>
  );
}
