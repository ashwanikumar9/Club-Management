import { useEffect, useState } from "react";
import { linkCode, type LinkedCollection } from "@/lib/store";

/** The address that lets somebody score a match or join a team. Empty until its code is known. */
export function useLinkCode(collection: LinkedCollection, id: string, user: string): { url: string; failed: boolean; renew: () => void } {
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let here = true;
    linkCode(collection, id, user)
      .then((c) => here && setCode(c))
      .catch(() => here && setFailed(true));
    return () => {
      here = false;
    };
  }, [collection, id, user]);

  const renew = () => {
    linkCode(collection, id, user, true)
      .then((c) => {
        setCode(c);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  };

  return { url: code && typeof window !== "undefined" ? `${window.location.origin}/${collection}/${id}/join/${code}` : "", failed, renew };
}
