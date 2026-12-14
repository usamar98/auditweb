"use client";

import { useId, useState } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  House,
  Leaf,
  LockKeyhole,
  MapPin,
  Snowflake,
  Sparkles,
  Wrench,
} from "lucide-react";
import { examples, type Sample } from "@/lib/marketing";
import "./pitch-machine.css";

const concepts = {
  roof: {
    icon: House,
    title: "Built for Texas skies.",
    photo: "/roofline-concept.webp",
    action: "Request an estimate",
    change: "Add a mobile estimate button",
  },
  leaf: {
    icon: Leaf,
    title: "Room to grow.",
    photo: "/design/garden.webp",
    action: "Plan a garden",
    change: "Connect the gallery to an inquiry",
  },
  pipes: {
    icon: Wrench,
    title: "Request a plumber",
    photo: "",
    action: "Request service",
    change: "Shorten the service request form",
  },
  air: {
    icon: Snowflake,
    title: "AC repair in Austin, TX",
    photo: "",
    action: "Search preview",
    change: "Write a local service description",
  },
  clean: {
    icon: Sparkles,
    title: "A cleaner home.",
    photo: "",
    action: "Book a cleaning",
    change: "Move booking to the first screen",
  },
};

function conceptFor(item: Sample) {
  return concepts[item.icon as keyof typeof concepts] ?? concepts.clean;
}

// These are illustrative client sites, separate from the interactive report controls.
function ConceptSite({ item }: { item: Sample }) {
  const { icon: Icon, photo, title, action } = conceptFor(item);
  return (
    <div className="pm-browser" aria-hidden="true">
      <div className="pm-chrome">
        <span>
          <i />
          <i />
          <i />
        </span>
        <span>
          <LockKeyhole /> {item.icon === "air" ? action : "Redesign preview"}
        </span>
      </div>
      <div className={"pm-site pm-" + item.icon}>
        {photo && (
          <Image
            src={photo}
            alt=""
            fill
            loading="eager"
            sizes="(max-width: 640px) 84vw, 520px"
            unoptimized
          />
        )}
        <div className="pm-name">
          <Icon /> {item.name}
        </div>
        <div className="pm-copy">
          <strong>{title}</strong>
          {item.icon === "pipes" && (
            <div className="pm-fields">
              <span>Phone number</span>
              <span>Service needed</span>
            </div>
          )}
          {item.icon === "clean" && (
            <div className="pm-days">
              {["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
          )}
          {item.icon === "air" ? (
            <p>
              Book air conditioning repair and seasonal maintenance from Hill
              Country HVAC in Austin, Texas.
            </p>
          ) : (
            <span className="pm-action">
              {action} <ArrowUpRight />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function PitchMachine({
  onReport,
}: {
  onReport?: (item: Sample) => void;
}) {
  const [index, setIndex] = useState(0);
  const item = examples[index];
  const id = useId();
  const { change } = conceptFor(item);
  function step(offset: number) {
    setIndex(
      (current) => (current + offset + examples.length) % examples.length,
    );
  }
  return (
    <div
      className="pitch-machine"
      role="group"
      aria-label="Sample pitch preview"
    >
      <div className="pm-canvas">
        <div className="pm-radar" aria-hidden="true">
          <div className="pm-track" />
          <MapPin />
        </div>
        <div id={id} aria-live="polite">
          <div className="pm-lead">
            <span className="pm-score">
              <svg viewBox="0 0 50 50" aria-hidden="true">
                <circle cx="25" cy="25" r="22" />
                <circle
                  cx="25"
                  cy="25"
                  r="22"
                  pathLength="100"
                  strokeDasharray={item.score + " 100"}
                />
              </svg>
              {item.score}
            </span>
            <div>
              <small>Sample lead · {item.city}</small>
              <strong>{item.name}</strong>
            </div>
          </div>
          <ConceptSite item={item} />
          <div className="pm-recommendation">
            <div>
              <CircleCheck />
              {item.issue}
            </div>
            <strong>{change}</strong>
            {onReport && (
              <button type="button" onClick={() => onReport(item)}>
                Open sample report <ArrowUpRight size={15} />
              </button>
            )}
          </div>
        </div>
        {onReport && (
          <div className="pm-controls">
            <button
              type="button"
              aria-label="Previous sample business"
              aria-controls={id}
              onClick={() => step(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              {index + 1} / {examples.length}
            </span>
            <button
              type="button"
              aria-label="Next sample business"
              aria-controls={id}
              onClick={() => step(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
