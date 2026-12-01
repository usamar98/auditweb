"use client";
import { useEffect, useRef, useState } from "react";
import { rememberAttribution } from "@/lib/attribution";
export function TrackingSettings({
  src,
  attributes,
}: {
  src: string;
  attributes: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  function enable() {
    rememberAttribution();
    if (!src || document.getElementById("pitchaudit-organizer")) return;
    const script = document.createElement("script");
    script.src = src;
    script.id = "pitchaudit-organizer";
    script.defer = true;
    for (const [key, value] of Object.entries(attributes)) {
      if (/^data-[a-z0-9-]+$/.test(key)) script.setAttribute(key, value);
    }
    document.head.appendChild(script);
  }
  useEffect(() => {
    if (localStorage.getItem("pitchaudit-analytics") === "allow") enable();
  }, [src, attributes]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  function choose(yes: boolean) {
    localStorage.setItem("pitchaudit-analytics", yes ? "allow" : "deny");
    if (yes) enable();
    else {
      sessionStorage.removeItem("pitchaudit-attribution");
      if (document.getElementById("pitchaudit-organizer"))
        window.location.reload();
    }
    dialog.current?.close();
    setOpen(false);
  }
  return (
    <>
      <button onClick={() => setOpen(true)}>Analytics preferences</button>
      {open && (
        <dialog
          className="report-dialog"
          ref={dialog}
          onCancel={() => setOpen(false)}
        >
          <div className="report-inner">
            <h3>Optional analytics</h3>
            <p>
              Allow campaign and referral attribution in this browser
              {src ? " and the official Ship or Die traffic tracker" : ""}. You
              can change this setting here at any time.
            </p>
            <div className="hero-actions">
              <button
                className="pa-btn pa-btn-primary"
                onClick={() => choose(true)}
              >
                Allow analytics
              </button>
              <button
                className="pa-btn pa-btn-outline"
                onClick={() => choose(false)}
              >
                Decline
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
