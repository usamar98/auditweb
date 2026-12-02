"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import {
  ArrowUpRight,
  Droplets,
  Fan,
  FileText,
  House,
  MapPin,
  Maximize,
  Minus,
  Plus,
  Sparkles,
  Sprout,
} from "lucide-react";
import {
  AUSTIN_MAP_HEIGHT,
  AUSTIN_MAP_PARKS_SOURCE_URL,
  AUSTIN_MAP_SOURCE_URL,
  AUSTIN_MAP_SRC,
  AUSTIN_MAP_WIDTH,
  projectAustinPoint,
} from "@/lib/austin-map";
import { examples, type Sample } from "@/lib/marketing";
import { GoogleAustinMap } from "./google-austin-map";
import "./austin-opportunity-map.css";

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Camera = Point & { zoom: number };
type MapProps = {
  selectedIndex: number;
  onSelect: (index: number) => void;
  onReport: (sample: Sample) => void;
};

const icons = {
  roof: House,
  pipes: Droplets,
  air: Fan,
  leaf: Sprout,
  clean: Sparkles,
};
const points = examples.map(({ latitude, longitude }) =>
  projectAustinPoint(latitude, longitude),
);
const extent = {
  left: Math.min(...points.map((p) => p.x)),
  right: Math.max(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)),
  bottom: Math.max(...points.map((p) => p.y)),
};
const zoomSteps = [1, 1.4, 2, 2.8, 4];
const initialSize = { width: 700, height: 450 };

function bounded(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function mapProjection(size: Size) {
  // Fit all pins with room for their heads, while retaining nearby street context.
  const cover = Math.max(
    size.width / AUSTIN_MAP_WIDTH,
    size.height / AUSTIN_MAP_HEIGHT,
  );
  const fit = Math.min(
    (size.width - 78) / Math.max(1, extent.right - extent.left),
    (size.height - 96) / Math.max(1, extent.bottom - extent.top),
  );
  const baseScale = Math.min(cover * 1.15, Math.max(0.02, fit));
  const home = {
    x: (extent.left + extent.right) / 2,
    y: (extent.top + extent.bottom) / 2 - 10 / baseScale,
    zoom: 0,
  };
  function constrain(camera: Camera): Camera {
    const scale = baseScale * zoomSteps[camera.zoom];
    const marginX = Math.min(AUSTIN_MAP_WIDTH / 2, size.width / (2 * scale));
    const marginY = Math.min(AUSTIN_MAP_HEIGHT / 2, size.height / (2 * scale));
    return {
      zoom: camera.zoom,
      x: bounded(camera.x, marginX, AUSTIN_MAP_WIDTH - marginX),
      y: bounded(camera.y, marginY, AUSTIN_MAP_HEIGHT - marginY),
    };
  }
  return { baseScale, home: constrain(home), constrain };
}

function LocalMap({
  selectedIndex,
  onSelect,
}: Pick<MapProps, "selectedIndex" | "onSelect">) {
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; from: Point; camera: Camera } | null>(
    null,
  );
  const [size, setSize] = useState<Size>(initialSize);
  const [view, setView] = useState<Camera | null>(null);
  const hintId = useId();
  const projection = mapProjection(size);
  const camera = projection.constrain(view ?? projection.home);
  const scale = projection.baseScale * zoomSteps[camera.zoom];

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const revealMarker = useCallback(
    (index: number) => {
      setView((previous) => {
        if (!previous) return null;
        const { baseScale, constrain } = mapProjection(size);
        const current = constrain(previous);
        const currentScale = baseScale * zoomSteps[current.zoom];
        const pin = points[index];
        const x = size.width / 2 + (pin.x - current.x) * currentScale;
        const y = size.height / 2 + (pin.y - current.y) * currentScale;
        if (x >= 28 && x <= size.width - 50 && y >= 53 && y <= size.height - 18)
          return previous;
        return constrain({ x: pin.x, y: pin.y, zoom: current.zoom });
      });
    },
    [size],
  );

  useEffect(() => {
    const update = requestAnimationFrame(() => revealMarker(selectedIndex));
    return () => cancelAnimationFrame(update);
  }, [revealMarker, selectedIndex]);

  function zoomBy(amount: number) {
    setView((previous) => {
      const current = projection.constrain(previous ?? projection.home);
      return projection.constrain({
        ...current,
        zoom: bounded(current.zoom + amount, 0, zoomSteps.length - 1),
      });
    });
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const stride = (event.shiftKey ? 145 : 65) / scale;
    switch (event.key) {
      case "ArrowLeft":
        setView(projection.constrain({ ...camera, x: camera.x - stride }));
        break;
      case "ArrowRight":
        setView(projection.constrain({ ...camera, x: camera.x + stride }));
        break;
      case "ArrowUp":
        setView(projection.constrain({ ...camera, y: camera.y - stride }));
        break;
      case "ArrowDown":
        setView(projection.constrain({ ...camera, y: camera.y + stride }));
        break;
      case "+":
      case "=":
        zoomBy(1);
        break;
      case "-":
        zoomBy(-1);
        break;
      case "Home":
        setView(null);
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      (event.target as Element).closest("a, button")
    )
      return;
    const node = event.currentTarget;
    node.focus({ preventScroll: true });
    node.setPointerCapture(event.pointerId);
    node.dataset.dragging = "true";
    drag.current = {
      pointer: event.pointerId,
      from: { x: event.clientX, y: event.clientY },
      camera,
    };
  }

  function movePan(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    setView(
      projection.constrain({
        zoom: active.camera.zoom,
        x: active.camera.x - (event.clientX - active.from.x) / scale,
        y: active.camera.y - (event.clientY - active.from.y) / scale,
      }),
    );
  }

  function endPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <>
      <p className="aum-sr" id={hintId}>
        Drag or use the arrow keys to pan. Use plus and minus to zoom, or Home
        to fit all locations. Tab to select a business.
      </p>
      <div
        className="aum-viewport aum-local"
        ref={stage}
        role="region"
        aria-label="Interactive Austin street map"
        aria-describedby={hintId}
        tabIndex={0}
        onKeyDown={handleKeys}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
      >
        <div
          className="aum-sheet"
          style={{
            width: AUSTIN_MAP_WIDTH * scale,
            height: AUSTIN_MAP_HEIGHT * scale,
            backgroundImage: `url("${AUSTIN_MAP_SRC}")`,
            transform: `translate3d(${size.width / 2 - camera.x * scale}px, ${size.height / 2 - camera.y * scale}px, 0)`,
          }}
        >
          {examples.map((sample, index) => {
            const { x, y } = points[index];
            const Icon = icons[sample.icon as keyof typeof icons] ?? MapPin;
            const selected = index === selectedIndex;
            const screenX = size.width / 2 + (x - camera.x) * scale;
            return (
              <button
                key={sample.name}
                className="aum-marker"
                type="button"
                data-austin-marker={index}
                aria-label={`Select ${sample.name} on map`}
                aria-pressed={selected}
                style={{
                  left: `${(100 * x) / AUSTIN_MAP_WIDTH}%`,
                  top: `${(100 * y) / AUSTIN_MAP_HEIGHT}%`,
                }}
                onFocus={() => revealMarker(index)}
                onClick={() => onSelect(index)}
              >
                <span className="aum-pin">
                  <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
                </span>
                {selected && (
                  <span
                    aria-hidden="true"
                    className="aum-pin-name"
                    data-left={screenX > size.width / 2}
                  >
                    {sample.name}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="aum-tools" role="group" aria-label="Map controls">
          <button
            type="button"
            className="aum-fit"
            onClick={() => setView(null)}
            aria-label="Fit all locations"
            title="Fit all locations"
          >
            <Maximize size={17} />
          </button>
          <div className="aum-zoom">
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={camera.zoom === zoomSteps.length - 1}
              onClick={() => zoomBy(1)}
            >
              <Plus size={19} />
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={camera.zoom === 0}
              onClick={() => zoomBy(-1)}
            >
              <Minus size={19} />
            </button>
          </div>
        </div>
        <span className="aum-sr" role="status">
          Map zoom {Math.round(zoomSteps[camera.zoom] * 100)} percent
        </span>
      </div>
      <div className="aum-map-foot">
        <span>Drag to explore</span>
        <span>
          Map data ·{" "}
          <a
            href={AUSTIN_MAP_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            U.S. Census Bureau
          </a>{" "}
          ·{" "}
          <a
            href={AUSTIN_MAP_PARKS_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            USGS
          </a>
        </span>
      </div>
    </>
  );
}

export function AustinOpportunityMap({
  selectedIndex,
  onSelect,
  onReport,
}: MapProps) {
  const [googleUnavailable, setGoogleUnavailable] = useState(false);
  const handleUnavailable = useCallback(() => setGoogleUnavailable(true), []);
  const index = examples[selectedIndex] ? selectedIndex : 0;
  const sample = examples[index];
  const Icon = icons[sample.icon as keyof typeof icons] ?? MapPin;
  return (
    <section className="aum-map" aria-label="Austin opportunity map">
      <header className="aum-heading">
        <h3>
          <MapPin size={17} />
          Austin, Texas
        </h3>
        <span>Illustrative business locations</span>
      </header>
      {process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY && !googleUnavailable ? (
        <div className="aum-viewport">
          <GoogleAustinMap
            selectedIndex={index}
            onSelect={onSelect}
            onUnavailable={handleUnavailable}
          />
        </div>
      ) : (
        <LocalMap selectedIndex={index} onSelect={onSelect} />
      )}
      <div className="aum-selected" aria-live="polite" aria-atomic="true">
        <div className="aum-business">
          <span className="aum-trade">
            <Icon size={20} />
          </span>
          <div>
            <small>{sample.industry}</small>
            <h4>{sample.name}</h4>
          </div>
        </div>
        <div className="aum-selection-actions">
          <button
            type="button"
            aria-label={`View sample report for ${sample.name}`}
            onClick={() => onReport(sample)}
          >
            <FileText size={14} />
            View report
          </button>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${sample.latitude},${sample.longitude}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open illustrative location for ${sample.name} in Google Maps`}
          >
            Google Maps <ArrowUpRight size={13} />
          </a>
        </div>
      </div>
    </section>
  );
}
