import CheckPanel from "./CheckPanel";

export const metadata = {
  title: "Pre-event check · Rally Scorer",
  description: "Check sign-in, the database and this device before an event starts.",
};

export default function CheckPage() {
  return <CheckPanel />;
}
