"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Mountain, PanelsTopLeft } from "lucide-react";

export function ConceptPreview() {
  const [concept, setConcept] = useState(true);
  return (
    <figure className="roof-study">
      <div className="concept-stage">
        <div className="sample-toolbar">
          <span>
            <PanelsTopLeft size={15} /> Sample redesign
          </span>
          <div
            className="sample-toggle"
            role="group"
            aria-label="Compare sample designs"
          >
            <button aria-pressed={!concept} onClick={() => setConcept(false)}>
              Before
            </button>
            <button aria-pressed={concept} onClick={() => setConcept(true)}>
              Concept
            </button>
          </div>
        </div>
        <div className="sample-browser">
          <div className="sample-chrome" aria-hidden="true">
            <i />
            <i />
            <i />
            <span>Lone Star Roofing</span>
          </div>
          {concept ? (
            <div className="roof-concept">
              <Image
                src="/roofline-concept.webp"
                alt="Standing-seam metal roof on a cedar-clad home"
                fill
                preload
                sizes="(max-width: 800px) 94vw, 47vw"
                unoptimized
              />
              <div className="roof-identity">
                <Mountain size={20} />
                <span>
                  LONE STAR <b>ROOFING</b>
                </span>
              </div>
              <div className="roof-headline">
                <small>AUSTIN, TEXAS</small>
                <strong>
                  Built for
                  <br />
                  <em>Texas skies.</em>
                </strong>
                <span>
                  Request an estimate <ArrowUpRight size={12} />
                </span>
              </div>
            </div>
          ) : (
            <div className="roof-before">
              <strong>Lone Star Roofing</strong>
              <small>
                Home &nbsp; | &nbsp; Services &nbsp; | &nbsp; About us
              </small>
              <b>Welcome to our website</b>
              <p>
                Residential roofing services in the Austin area. Learn more
                about our company and the work we do.
              </p>
              <span>Contact information below ↓</span>
            </div>
          )}
        </div>
        <div className="concept-subtitle" aria-live="polite">
          <span className="concept-marker" />
          {concept
            ? "Estimate request visible on arrival"
            : "Estimate request buried below the fold"}
        </div>
      </div>
      <figcaption>
        <span>
          Lone Star Roofing <i>/</i> Concept study
        </span>
        <Link href="/design">
          Design studio <ArrowUpRight size={15} />
        </Link>
      </figcaption>
    </figure>
  );
}
