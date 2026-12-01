"use client";

import { useEffect } from "react";
import { CreditCard } from "lucide-react";
import { useActiveOffer } from "@/components/use-active-offer";
import { OFFERS, MONTHLY_PACKAGE_ALLOWANCE, type OfferId } from "@/lib/pricing";
import { action, label } from "./client";
import {
  accessLabel,
  checkoutState,
  consumeOffer,
  type PurchaseIntent,
} from "./offer-selection";
import { useWorkspace } from "./shell";
import type { BillingAccess } from "./types";
import { Badge, Heading, Metric, Panel, useTask } from "./ui";

export function WorkspaceOffers({
  active,
  billing,
  selected,
  busy,
  onCheckout,
}: {
  active: OfferId | null;
  billing?: BillingAccess;
  selected: OfferId | null;
  busy: boolean;
  onCheckout: (offer: OfferId) => void;
}) {
  return (
    <Panel title="Paid access">
      <p>
        Both offers include {MONTHLY_PACKAGE_ALLOWANCE} sales packages each
        month, website monitoring, branded proposals, and engagement analytics.
        One sales package covers an audit, redesign concept, and proposal for
        one prospect.
      </p>
      <div className="wk-two">
        {Object.values(OFFERS).map((offer) => {
          const control = checkoutState(offer.id, active, billing);
          return (
            <article
              className={
                "wk-tier" + (active === offer.id ? " wk-selected-tier" : "")
              }
              key={offer.id}
            >
              <h3>{offer.name}</h3>
              <strong>
                ${offer.amountCents / 100}
                <small>
                  {offer.id === "lifetime" ? " one-time" : " / month"}
                </small>
              </strong>
              <p>
                {offer.id === "lifetime"
                  ? "Available through 16 December 2026, Karachi time."
                  : "Available from 17 December 2026, Karachi time."}
              </p>
              {offer.id === "lifetime" &&
                billing?.hasSubscription &&
                !billing.lifetime &&
                active === "lifetime" && (
                  <p>
                    Switching to Lifetime ends subscription renewals after your
                    current paid period.
                  </p>
                )}
              <button
                className="wk-primary"
                disabled={!control.enabled || busy}
                onClick={() => onCheckout(offer.id)}
              >
                {control.label}
              </button>
            </article>
          );
        })}
      </div>
      {selected && active && selected !== active && (
        <p className="wk-note" role="status">
          {selected === "lifetime"
            ? "The Lifetime offer you selected has ended. Monthly billing is now available."
            : "The monthly offer you selected opens on 17 December 2026. Lifetime access is currently available."}
        </p>
      )}
    </Panel>
  );
}

export function Billing({
  initialOffer,
  intent,
  returned,
}: {
  initialOffer: OfferId;
  intent: PurchaseIntent | null;
  returned: boolean;
}) {
  const { data, reload } = useWorkspace();
  const active = useActiveOffer(initialOffer);
  const { billing, credits, workspace } = data;
  const task = useTask();
  const selected = intent === "available" ? active : intent;
  const current = accessLabel(workspace.plan, billing);

  useEffect(() => {
    if (intent) consumeOffer();
  }, [intent]);

  useEffect(() => {
    if (!returned) return;
    // A Stripe redirect may arrive before its signed webhook.
    let refreshes = 0;
    const timer = window.setInterval(() => {
      reload();
      if (++refreshes >= 6) window.clearInterval(timer);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [returned, reload]);

  function checkout(offer: OfferId) {
    return task.run(async () => {
      const response = await action<{ url: string }>("checkout", { offer });
      window.location.assign(response.url);
    });
  }

  return (
    <>
      <Heading
        title="Billing and credits"
        description="Manage your access, payments, and sales package usage."
      >
        <Badge>{current}</Badge>
      </Heading>
      <div className="wk-metrics three">
        <Metric label="Package credits remaining" value={credits.allowance} />
        <Metric label="Additional credits" value={credits.extra} />
        <Metric label="Current access" value={current} />
      </div>
      {returned && (
        <div className="wk-alert" role="status">
          Back from checkout. Your current access reflects payments confirmed by
          Stripe.{" "}
          <button className="wk-text-link" onClick={reload}>
            Refresh billing
          </button>
        </div>
      )}
      {!billing && (
        <div className="wk-alert" role="status">
          Your payment details are unavailable.{" "}
          <button className="wk-text-link" onClick={reload}>
            Refresh billing
          </button>
        </div>
      )}
      {task.feedback}
      <WorkspaceOffers
        active={active}
        billing={billing}
        selected={selected}
        busy={task.busy}
        onCheckout={checkout}
      />
      {billing?.hasCustomer && (
        <Panel title="Billing portal">
          <p>
            {billing.hasSubscription
              ? "Manage your subscription, payment method, and invoices."
              : "Review your payment details and invoices."}
          </p>
          {billing.hasSubscription && (
            <p>Subscription status · {label(billing.subscriptionStatus)}</p>
          )}
          <button
            className="wk-secondary"
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                const response = await action<{ url: string }>("portal", {});
                window.location.assign(response.url);
              })
            }
          >
            <CreditCard size={15} />
            Open billing portal
          </button>
        </Panel>
      )}
    </>
  );
}
