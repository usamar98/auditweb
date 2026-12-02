"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "./client";
import { Field, Submit, useTask } from "./ui";

export function ReviewRequestForm({
  agency,
  token,
}: {
  agency: string;
  token: string;
}) {
  const [submitted, setSubmitted] = useState(false);
  const task = useTask();
  if (submitted)
    return (
      <div className="wk-alert" role="status">
        <strong>Request received</strong>
        <br />
        {agency} can now review your website and follow up by email.
      </div>
    );
  return (
    <form
      method="post"
      className="wk-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void task.run(async () => {
          await api("/api/review-request/" + token, {
            business: form.get("business"),
            email: form.get("email"),
            website: form.get("website"),
            consent: form.has("consent"),
          });
          setSubmitted(true);
        });
      }}
    >
      <Field label="Business name">
        <input
          required
          name="business"
          autoComplete="organization"
          maxLength={120}
        />
      </Field>
      <Field label="Business website">
        <input
          required
          name="website"
          inputMode="url"
          autoComplete="url"
          placeholder="yourbusiness.com"
          maxLength={2048}
        />
      </Field>
      <Field label="Your email">
        <input
          required
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
        />
      </Field>
      <label className="wk-check review-intake-consent">
        <input type="checkbox" required name="consent" />
        <span>
          I represent this business and agree that {agency} may review this
          website and contact me by email about this request.
        </span>
      </label>
      {task.feedback}
      <Submit busy={task.busy}>Request my website review</Submit>
      <Link className="wk-text-link" href="/privacy">
        SiteToPitch privacy policy
      </Link>
    </form>
  );
}
