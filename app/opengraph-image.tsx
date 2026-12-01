import { ImageResponse } from "next/og";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "PitchAudit — Discover. Qualify. Pitch. Close.";
export default function Og() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#192920",
        color: "white",
        padding: 76,
        justifyContent: "space-between",
      }}
    >
      <div style={{ display: "flex", fontSize: 40, color: "#b6efa9" }}>
        PitchAudit
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 72,
          lineHeight: 1.06,
          letterSpacing: -3,
          maxWidth: 980,
        }}
      >
        Find your next client before your competitors do.
      </div>
      <div style={{ display: "flex", fontSize: 26, color: "#bbcbbd" }}>
        Discover. Qualify. Pitch. Close.
      </div>
    </div>,
    size,
  );
}
