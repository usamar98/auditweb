"use client";

import Link from "next/link";
import {
  ArrowRight,
  Check,
  Infinity as InfinityIcon,
  CalendarDays,
} from "lucide-react";
import { MONTHLY_PACKAGE_ALLOWANCE, OFFERS, type OfferId } from "@/lib/pricing";
import { useActiveOffer } from "./use-active-offer";

export function OfferBanner({ initial }: { initial: OfferId }) {
  const offer = OFFERS[useActiveOffer(initial) ?? initial];
  return (
    <Link href="/pricing" className="offer-banner">
      <strong>{offer.name} access</strong>
      <span aria-hidden="true">·</span>
      <span>
        ${offer.amountCents / 100}
        {offer.id === "lifetime" ? " once through Dec 16" : " per month"}
      </span>
      <ArrowRight size={13} aria-hidden="true" />
    </Link>
  );
}

export function Pricing({ initial }: { initial?: OfferId }) {
  const active = useActiveOffer(initial);
  return (
    <div className="offer-list">
      <div className="offer-grid">
        {Object.values(OFFERS).map((offer) => {
          const lifetime = offer.id === "lifetime";
          const available = offer.id === active;
          const Icon = lifetime ? InfinityIcon : CalendarDays;
          return (
            <article
              key={offer.id}
              className="offer-card"
              data-offer={offer.id}
              data-active={available}
            >
              <div className="offer-top">
                <Icon size={23} />
                <span>
                  {available
                    ? "Available now"
                    : lifetime
                      ? "Offer ended"
                      : "Opens Dec 17"}
                </span>
              </div>
              <h3>{lifetime ? "Lifetime access" : "Monthly access"}</h3>
              <div className="offer-price">
                ${offer.amountCents / 100}
                <small>{lifetime ? "USD · once" : "USD / month"}</small>
              </div>
              <p>
                {lifetime
                  ? "One payment for ongoing access. The lifetime offer closes December 16, 2026 at 11:59:59 pm Pakistan time."
                  : "A monthly subscription with the same tools and allowance. Available from December 17, 2026, Pakistan time."}
              </p>
              <ul>
                {[
                  MONTHLY_PACKAGE_ALLOWANCE + " sales packages each month",
                  "Website audits and editable redesign concepts",
                  "Branded proposals, PDF export and analytics",
                  "Bulk analysis and website monitoring",
                ].map((feature) => (
                  <li key={feature}>
                    <Check size={15} />
                    {feature}
                  </li>
                ))}
              </ul>
              {available ? (
                <Link href={"/register?offer=" + offer.id} className="pa-btn">
                  {lifetime ? "Get lifetime access" : "Choose monthly access"}
                  <ArrowRight size={16} />
                </Link>
              ) : (
                <button className="pa-btn" disabled>
                  {lifetime ? "Lifetime offer closed" : "Available December 17"}
                </button>
              )}
            </article>
          );
        })}
      </div>
      <p className="offer-footnote">
        A sales package covers one prospect’s audit, redesign concept and
        proposal.{" "}
        <Link href="/register">
          Try a limited audit free <span aria-hidden="true">↗</span>
        </Link>
      </p>
    </div>
  );
}
