import { ImageResponse } from "next/og";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "SiteToPitch website audits and redesign proposals for agencies";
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
        SiteToPitch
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
        Turn a website audit into a redesign proposal.
      </div>
      <div style={{ display: "flex", fontSize: 26, color: "#bbcbbd" }}>
        Website audits, redesign concepts and client proposals for agencies
      </div>
    </div>,
    size,
  );
}
