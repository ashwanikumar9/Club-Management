"use client";

import { Glyph } from "@/components/Glyph";
import { findPerson, useInvitedAs, useNames } from "@/lib/directory";
import { IdentityForm } from "./IdentityForm";

/** Adds somebody by username, mobile number or email. What comes back is their id; the number goes no further. */
export function PersonForm({ submitLabel = "Add", onPerson }: { submitLabel?: string; /** Returns a message to show, or null. */ onPerson: (id: string) => string | null }) {
  return (
    <IdentityForm
      submitLabel={submitLabel}
      allowUsername
      placeholder="@username or number"
      note="An email works too. Others see a username, never the number or email you type."
      onSubmit={async (key) => {
        const found = await findPerson(key);
        return "error" in found ? found.error : onPerson(found.id);
      }}
    />
  );
}

/** People already added, each with a way to take them off again. */
export function PeopleChips({ people, onRemove, className = "" }: { people: string[]; onRemove: (id: string) => void; className?: string }) {
  const name = useNames();
  const invitedAs = useInvitedAs();
  if (people.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {people.map((id) => {
        const label = name(id);
        const hint = invitedAs(id);
        return (
          <li key={id} className="flex min-w-0 items-center gap-1.5 rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm">
            <Glyph name="people" className="h-4 w-4 shrink-0 text-muted" />
            <span className="min-w-0 truncate" title={hint}>
              {label}
            </span>
            <button type="button" aria-label={`Remove ${label}`} onClick={() => onRemove(id)} className="px-2 text-muted">
              <Glyph name="close" className="h-4 w-4" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
