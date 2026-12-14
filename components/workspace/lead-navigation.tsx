"use client";

import {
  createContext,
  useContext,
  useMemo,
  type ComponentProps,
  type ReactElement,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

// The same tools also run as standalone pages. Only a Leads workspace provides
// the panel navigator. Ordinary links still support opening in another tab.
export const LeadPreview = createContext<
  null | ((content: ReactElement) => void)
>(null);
export const LeadNavigation = createContext<
  null | ((href: string, replace?: boolean) => boolean)
>(null);

export function LeadLink({
  onClick,
  href,
  ...props
}: ComponentProps<typeof Link>) {
  const open = useContext(LeadNavigation);
  return (
    <Link
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          props.target ||
          typeof href !== "string"
        )
          return;
        if (open?.(href)) event.preventDefault();
      }}
    />
  );
}

export function useLeadRouter() {
  const router = useRouter();
  const open = useContext(LeadNavigation);
  return useMemo(
    () => ({
      push(href: string) {
        if (!open?.(href)) router.push(href);
      },
      replace(href: string) {
        if (!open?.(href, true)) router.replace(href);
      },
    }),
    [open, router],
  );
}
