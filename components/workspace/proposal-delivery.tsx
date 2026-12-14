"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
} from "lucide-react";
import { multiplePhones, whatsappLink } from "@/lib/discovery/lead";
import type { LeadContact } from "@/lib/discovery/types";
import { action, api, errorText } from "./client";
import { Field, Panel, useTask } from "./ui";
import { phoneDraftUrl, proposalLinkToken } from "./proposal-delivery-links";
import "./proposal-delivery.css";

type Delivery = { proposalId: string; shareToken: string; onSent?: () => void };
const channels = {
  Email: Mail,
  WhatsApp: MessageCircle,
  SMS: MessageSquare,
  Telegram: Send,
};
type Channel = keyof typeof channels;

function CopyText({ text, label }: { text: string; label: string }) {
  const task = useTask();
  return (
    <div>
      <button
        type="button"
        className="wk-secondary"
        disabled={task.busy}
        onClick={() =>
          task.run(async () => {
            await navigator.clipboard.writeText(text);
            return "Copied to clipboard.";
          })
        }
      >
        <Copy size={15} />
        {label}
      </button>
      {task.feedback}
    </div>
  );
}

function EmailDelivery({
  onSent,
  proposalId,
  shareToken,
  emailHint,
}: Delivery & { emailHint?: string }) {
  const [email, setEmail] = useState(emailHint || "");
  const [consent, setConsent] = useState(false);
  const [receipt, setReceipt] = useState<{
    email: string;
    previouslyAccepted: boolean;
  } | null>(null);
  const request = useRef({ recipient: "", id: "" });
  const task = useTask();
  const recipient = email.trim().toLowerCase();
  const accepted = receipt?.email === recipient;
  return (
    <form
      className="wk-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!consent || !recipient || accepted) return;
        void task.run(async () => {
          if (request.current.recipient !== recipient)
            request.current = { recipient, id: crypto.randomUUID() };
          const result = await api<{
            status: "accepted";
            previouslyAccepted?: boolean;
          }>("/api/workspace/proposal-email", {
            proposalId,
            shareToken,
            email: recipient,
            consent,
            requestId: request.current.id,
          });
          if (result?.status !== "accepted")
            throw new Error(
              "Email acceptance could not be confirmed. Try again.",
            );
          onSent?.();
          setReceipt({
            email: recipient,
            previouslyAccepted: !!result.previouslyAccepted,
          });
        });
      }}
    >
      <Field
        label="Recipient email"
        hint={
          emailHint
            ? "From saved business contacts. Confirm the recipient and their permission."
            : undefined
        }
      >
        <input
          type="email"
          required
          maxLength={254}
          placeholder="client@example.com"
          value={email}
          disabled={task.busy}
          onChange={(e) => {
            setEmail(e.target.value);
            setConsent(false);
          }}
        />
      </Field>
      <label className="wk-check">
        <input
          type="checkbox"
          required
          checked={consent}
          disabled={task.busy}
          onChange={(e) => setConsent(e.target.checked)}
        />
        This recipient requested this proposal or agreed to receive it by email.
      </label>
      {task.feedback}
      {accepted && (
        <p className="wk-alert" role="status">
          {receipt.previouslyAccepted
            ? "This proposal was already accepted for delivery to"
            : "Email accepted for delivery to"}{" "}
          {receipt.email}.
        </p>
      )}
      <div className="wk-inline">
        <button
          type="submit"
          className="wk-primary"
          disabled={task.busy || !recipient || !consent || accepted}
        >
          {accepted ? <Check size={15} /> : <Mail size={15} />}
          {task.busy ? "Sending email…" : "Send email"}
        </button>
      </div>
    </form>
  );
}

function PhoneDraft({
  channel,
  shareUrl,
  title,
  phoneHint,
}: {
  phoneHint?: string;
  channel: "WhatsApp" | "SMS";
  shareUrl: string;
  title: string;
}) {
  const [phone, setPhone] = useState(phoneHint || "");
  const [note, setNote] = useState(
    "Here’s the proposal for your review: " + title,
  );
  const message = [note.trim(), shareUrl].filter(Boolean).join("\n\n");
  const href = phoneDraftUrl(channel, phone, message);
  const whatsapp = channel === "WhatsApp";
  return (
    <div className="wk-form">
      <Field
        label={whatsapp ? "Recipient phone (optional)" : "Recipient phone"}
        hint={
          whatsapp
            ? "Include + and the country code, or leave blank to choose a WhatsApp contact."
            : "Include + and the country code."
        }
      >
        <input
          type="tel"
          autoComplete="off"
          placeholder="+1 202 555 0123"
          value={phone}
          maxLength={36}
          aria-invalid={!!phone && !href}
          onChange={(e) => setPhone(e.target.value)}
        />
      </Field>
      <Field
        label="Message"
        hint="Your published proposal link is included automatically."
      >
        <textarea
          rows={2}
          maxLength={800}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <p className="wk-note">
        {whatsapp
          ? "Review and send the draft in WhatsApp."
          : "Review and send the draft in your messaging app. If your device opens a blank message, paste the copied text."}
      </p>
      <div className="wk-inline">
        {href ? (
          <a
            href={href}
            className="wk-primary"
            target={whatsapp ? "_blank" : undefined}
            rel="noreferrer"
          >
            <ExternalLink size={15} />
            Open {whatsapp ? "WhatsApp" : "SMS draft"}
          </a>
        ) : (
          <button className="wk-primary" type="button" disabled>
            <ExternalLink size={15} />
            Open {whatsapp ? "WhatsApp" : "SMS draft"}
          </button>
        )}
        <CopyText text={message} label="Copy message" />
      </div>
    </div>
  );
}

type TelegramStatus =
  | "unconfigured"
  | "unlinked"
  | "pending"
  | "linked"
  | "sending"
  | "accepted"
  | "uncertain"
  | "failed";
type TelegramConnection = {
  status: TelegramStatus;
  inviteUrl?: string;
  expiresAt?: string;
  recipientName?: string;
};
type TelegramAction = "status" | "invite" | "send";
const telegramPath = "/api/workspace/proposal-telegram";
const telegramDescriptions: Record<TelegramStatus, string> = {
  unconfigured:
    "The Telegram bot is not configured for this site. You can share the proposal from your Telegram account below.",
  unlinked:
    "Create a private invitation for your client. They must open it and start the bot before you can send the proposal.",
  pending:
    "Waiting for the client to open their invitation and tap Start. Refresh the connection after they finish.",
  linked:
    "The client connected to the bot. Confirm the recipient before sending.",
  sending: "Telegram submission is in progress. Refresh to check its status.",
  accepted: "Telegram accepted the proposal message.",
  uncertain:
    "Telegram may have received the proposal. Check with the recipient before following up.",
  failed:
    "Telegram could not accept the proposal. You can try again or invite another recipient.",
};

function TelegramDelivery({
  onSent,
  proposalId,
  shareToken,
  shareUrl,
  title,
}: Delivery & { shareUrl: string; title: string }) {
  const [connection, setConnection] = useState<TelegramConnection | null>(null);
  const [loadError, setLoadError] = useState("");
  const task = useTask();
  useEffect(() => {
    const controller = new AbortController();
    api<TelegramConnection>(
      telegramPath,
      { action: "status", proposalId, shareToken },
      controller.signal,
    ).then(
      (result) => {
        if (!controller.signal.aborted) setConnection(result);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoadError(errorText(error));
      },
    );
    return () => controller.abort();
  }, [proposalId, shareToken]);
  function perform(operation: TelegramAction) {
    void task.run(async () => {
      setLoadError("");
      try {
        const next = await api<TelegramConnection>(telegramPath, {
          action: operation,
          proposalId,
          shareToken,
        });
        if (operation === "send" && next.status === "accepted") onSent?.();
        setConnection((previous) => ({
          ...next,
          inviteUrl:
            next.inviteUrl ||
            (next.status === "pending" && previous?.expiresAt === next.expiresAt
              ? previous?.inviteUrl
              : undefined),
        }));
      } catch (error) {
        if (operation === "send") setConnection(null);
        setLoadError(errorText(error));
      }
    });
  }
  const status = connection?.status;
  const manualUrl =
    "https://t.me/share/url?" +
    new URLSearchParams({ url: shareUrl, text: title });
  return (
    <div className="wk-form">
      {loadError && (
        <p className="wk-alert error" role="alert">
          {loadError}
        </p>
      )}
      {status ? (
        <p className="wk-note" role="status">
          {telegramDescriptions[status]}
        </p>
      ) : (
        !loadError &&
        !task.busy &&
        !connection && (
          <p className="wk-note">Checking the Telegram connection…</p>
        )
      )}
      {connection?.recipientName && (
        <p>
          Recipient · <strong>{connection.recipientName}</strong>
        </p>
      )}
      {status === "pending" && connection?.inviteUrl && (
        <Field
          label="Private invitation link"
          hint="Share only with the intended recipient. The invitation expires in 30 minutes."
        >
          <input
            readOnly
            value={connection.inviteUrl}
            onFocus={(e) => e.target.select()}
          />
        </Field>
      )}
      {task.feedback}
      <div className="wk-inline">
        {(status === "linked" || status === "failed") && (
          <button
            className="wk-primary"
            type="button"
            disabled={task.busy}
            onClick={() => perform("send")}
          >
            <Send size={15} />
            Send via Telegram bot
          </button>
        )}
        {(status === "unlinked" ||
          status === "pending" ||
          status === "failed") && (
          <button
            type="button"
            className={status === "unlinked" ? "wk-primary" : "wk-secondary"}
            disabled={task.busy}
            onClick={() => perform("invite")}
          >
            {status === "pending" ? "Replace invitation" : "Create invitation"}
          </button>
        )}
        {status === "pending" && connection?.inviteUrl && (
          <CopyText text={connection.inviteUrl} label="Copy invitation" />
        )}
        {(status === "pending" || status === "sending" || loadError) && (
          <button
            type="button"
            className="wk-secondary"
            disabled={task.busy}
            onClick={() => perform("status")}
          >
            Refresh connection
          </button>
        )}
      </div>
      <div className="wk-inline">
        <a
          className="wk-secondary"
          href={manualUrl}
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={15} />
          Share from my Telegram account
        </a>
      </div>
    </div>
  );
}

export function RestoreProposalLink({
  id,
  restored,
}: {
  id: string;
  restored: (url: string) => void;
}) {
  const task = useTask();
  return (
    <form
      className="wk-form"
      onSubmit={(e) => {
        e.preventDefault();
        const token = proposalLinkToken(
          String(new FormData(e.currentTarget).get("url") || ""),
        );
        void task.run(async () => {
          if (!token)
            throw new Error(
              "Paste the full published proposal URL containing /p/.",
            );
          const result = await action<{ url: string }>("restore-share", {
            id,
            token,
          });
          restored(result.url);
        });
      }}
    >
      <Field
        label="Existing proposal link"
        hint="Paste the link you already shared, or generate a replacement in the editor above."
      >
        <input
          name="url"
          type="url"
          required
          placeholder="https://sitetopitch.com/p/…"
        />
      </Field>
      {task.feedback}
      <div className="wk-inline">
        <button type="submit" className="wk-secondary" disabled={task.busy}>
          Use existing link
        </button>
      </div>
    </form>
  );
}

export function ProposalDelivery({
  onSent,
  contacts = [],
  proposalId,
  shareUrl,
  title,
}: {
  onSent?: () => void;
  contacts?: LeadContact[];
  proposalId: string;
  shareUrl: string;
  title: string;
}) {
  const whatsApp = contacts
    .filter((c) => c.kind === "social")
    .map((c) => whatsappLink(c.value))
    .find(Boolean);
  const [channel, setChannel] = useState<Channel>("Email");
  const shareToken = proposalLinkToken(shareUrl);
  if (!shareToken) return null;
  return (
    <Panel title="Send proposal">
      <div
        className="wk-tabs wk-delivery-channels"
        role="group"
        aria-label="Delivery channel"
      >
        {(Object.keys(channels) as Channel[]).map((name) => {
          const Icon = channels[name];
          return (
            <button
              type="button"
              key={name}
              aria-pressed={name === channel}
              onClick={() => setChannel(name)}
            >
              <Icon size={15} aria-hidden="true" />
              {name}
            </button>
          );
        })}
      </div>
      <div className="wk-delivery-body">
        {channel === "Email" && (
          <EmailDelivery
            onSent={onSent}
            proposalId={proposalId}
            shareToken={shareToken}
            emailHint={contacts.find((c) => c.kind === "email")?.value}
          />
        )}
        {(channel === "WhatsApp" || channel === "SMS") && (
          <PhoneDraft
            key={channel}
            channel={channel}
            phoneHint={
              channel === "WhatsApp"
                ? whatsApp && "+" + whatsApp.split("/").pop()
                : multiplePhones(contacts)
                  ? undefined
                  : contacts.find(
                      (c) => c.kind === "phone" && c.value.startsWith("+"),
                    )?.value
            }
            shareUrl={shareUrl}
            title={title}
          />
        )}
        {channel === "Telegram" && (
          <TelegramDelivery
            onSent={onSent}
            proposalId={proposalId}
            shareToken={shareToken}
            shareUrl={shareUrl}
            title={title}
          />
        )}
      </div>
    </Panel>
  );
}
