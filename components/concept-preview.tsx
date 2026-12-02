"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Menu,
  Monitor,
  Mountain,
  Smartphone,
} from "lucide-react";
import "./concept-preview.css";

type Device = "desktop" | "mobile";
type Version = "before" | "concept";

function RoofingSite({ version }: { version: Version }) {
  const redesigned = version === "concept";
  return (
    <div className="cp-site">
      <div className="cp-masthead">
        <span className="cp-wordmark">
          {redesigned && <Mountain size={16} strokeWidth={1.7} />}Lone Star
          Roofing
        </span>
        <span className="cp-links">
          {redesigned ? (
            <>
              Services <i /> Our work
            </>
          ) : (
            <>
              Home <i /> Services <i /> About
            </>
          )}
        </span>
        <Menu className="cp-site-menu" size={13} />
      </div>
      <div className="cp-site-main">
        <div className="cp-site-copy">
          {redesigned ? (
            <>
              <small>Austin, Texas</small>
              <strong>
                Built for <em>Texas skies.</em>
              </strong>
              <span className="cp-estimate">
                Request an estimate <ArrowUpRight size={11} />
              </span>
            </>
          ) : (
            <>
              <strong>Welcome to our website</strong>
              <p>
                Residential roofing services in the Austin area. Learn more
                about our company and the work we do.
              </p>
              <span className="cp-contact">Contact information below ↓</span>
            </>
          )}
        </div>
        <div className="cp-site-photo">
          <Image
            src="/roofline-concept.webp"
            alt="Standing-seam metal roof on a cedar-clad home"
            fill
            sizes="(max-width: 650px) 38vw, 320px"
            unoptimized
          />
        </div>
      </div>
    </div>
  );
}

export function ConceptPreview() {
  const [version, setVersion] = useState<Version>("concept");
  const [device, setDevice] = useState<Device>("desktop");
  const previewId = useId();
  const concept = version === "concept";
  const finding = concept
    ? "Estimate request visible on arrival"
    : "Estimate request buried below the fold";
  return (
    <figure className="cp-preview" data-device={device} data-version={version}>
      <div className="cp-controls">
        <div
          className="cp-switch"
          role="group"
          aria-label="Compare sample designs"
        >
          <button
            type="button"
            aria-controls={previewId}
            aria-pressed={!concept}
            onClick={() => setVersion("before")}
          >
            Before
          </button>
          <button
            type="button"
            aria-controls={previewId}
            aria-pressed={concept}
            onClick={() => setVersion("concept")}
          >
            Concept
          </button>
        </div>
        <div
          className="cp-switch cp-device-switch"
          role="group"
          aria-label="Preview device"
        >
          <button
            type="button"
            aria-controls={previewId}
            aria-pressed={device === "desktop"}
            onClick={() => setDevice("desktop")}
          >
            <Monitor size={14} />
            Desktop
          </button>
          <button
            type="button"
            aria-controls={previewId}
            aria-pressed={device === "mobile"}
            onClick={() => setDevice("mobile")}
          >
            <Smartphone size={13} />
            Mobile
          </button>
        </div>
      </div>
      <div className="cp-canvas">
        <div
          className="cp-device"
          id={previewId}
          role="img"
          aria-label={`Lone Star Roofing, ${device} ${concept ? "redesign concept" : "original website"} preview. ${concept ? "A roof photograph, the headline Built for Texas skies, and a prominent estimate button." : "An introductory company message, a roof photograph, and a link to contact information lower on the page."}`}
        >
          <div className="cp-browser-bar" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>lonestarroofing.example</span>
          </div>
          <div className="cp-speaker" aria-hidden="true">
            <i />
          </div>
          <RoofingSite version={version} />
        </div>
      </div>
      <figcaption>
        <span className="cp-finding" role="status">
          <span className="cp-finding-mark" aria-hidden="true">
            {concept && <Check size={11} />}
          </span>
          <span className="cp-sr">
            {device === "desktop" ? "Desktop" : "Mobile"} preview.{" "}
          </span>
          <span>{finding}</span>
        </span>
        <Link href="/design">
          Design studio <ArrowUpRight size={13} />
        </Link>
      </figcaption>
    </figure>
  );
}
