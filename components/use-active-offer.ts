"use client";

import { useSyncExternalStore } from "react";
import {
  getActiveOffer,
  LIFETIME_ENDS_AT_MS,
  type OfferId,
} from "@/lib/pricing";

function subscribe(update: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function refresh() {
    clearTimeout(timer);
    update();
    const remaining = LIFETIME_ENDS_AT_MS - Date.now();
    if (remaining > 0)
      timer = setTimeout(refresh, Math.min(remaining, 2_147_483_647));
  }
  refresh();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("focus", refresh);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
    window.removeEventListener("focus", refresh);
  };
}

export function useActiveOffer(initial?: OfferId): OfferId | null {
  return useSyncExternalStore(
    subscribe,
    () => getActiveOffer().id,
    () => initial ?? null,
  );
}
