"use client";
import { useEffect, useRef } from "react";
import { examples } from "@/lib/marketing";

const source = "pitchaudit-google-map";
const locations = examples.map(({ name, latitude, longitude }) => ({
  name,
  lat: latitude,
  lng: longitude,
}));

export function focusGoogleOpportunity(container: HTMLElement, index: number) {
  const frame = container.querySelector<HTMLIFrameElement>(
    "iframe.google-austin-map",
  );
  if (!frame?.contentWindow) return false;
  frame.contentWindow.postMessage(
    { source, type: "focus", index },
    window.location.origin,
  );
  return true;
}

export function GoogleAustinMap({
  selectedIndex,
  onSelect,
  onUnavailable,
}: {
  selectedIndex: number;
  onSelect: (index: number) => void;
  onUnavailable: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    function receive(message: MessageEvent) {
      if (
        message.origin !== window.location.origin ||
        message.source !== frame.current?.contentWindow ||
        message.data?.source !== source
      )
        return;
      const { type, index } = message.data;
      if (type === "visible" || type === "unavailable")
        clearTimeout(timer.current);
      if (type === "unavailable") onUnavailable();
      if (
        type === "selected" &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < locations.length
      )
        onSelect(index);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [onSelect, onUnavailable]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    frame.current?.contentWindow?.postMessage(
      { source, type: "select", index: selectedIndex },
      window.location.origin,
    );
  }, [selectedIndex]);

  function initialize() {
    clearTimeout(timer.current);
    timer.current = setTimeout(onUnavailable, 15000);
    frame.current?.contentWindow?.postMessage(
      {
        source,
        type: "initialize",
        key: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
        locations,
        index: selectedIndex,
      },
      window.location.origin,
    );
  }
  return (
    <iframe
      ref={frame}
      className="google-austin-map"
      title="Google Maps street map of Austin opportunities"
      src="/maps/google"
      loading="lazy"
      onLoad={initialize}
      onError={onUnavailable}
      style={{
        width: "100%",
        height: "100%",
        position: "absolute",
        inset: 0,
        border: 0,
      }}
    />
  );
}
