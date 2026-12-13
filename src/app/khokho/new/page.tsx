import { Suspense } from "react";
import { NewKhoKhoForm } from "./NewKhoKhoForm";

export const metadata = { title: "New kho-kho match · Khelfolio" };

export default function NewKhoKhoPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-muted">Loading…</p>}>
      <NewKhoKhoForm />
    </Suspense>
  );
}
