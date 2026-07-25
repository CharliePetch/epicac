import { ImageResponse } from "next/og";
import { AUTHOR } from "@/lib/site";

export const alt = "EPICAC — Free Online Solver. Every Problem Is Constraints And Cells.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "flex-start",
          background: "#0e1111",
          padding: "80px",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 999,
              background: "#2dd4bf",
            }}
          />
          <div
            style={{
              fontSize: 96,
              fontWeight: 700,
              color: "#ffffff",
              letterSpacing: "0.14em",
            }}
          >
            EPICAC
          </div>
        </div>
        <div style={{ fontSize: 34, color: "#c2c8c6", marginTop: 28 }}>
          Every Problem Is Constraints And Cells
        </div>
        <div style={{ fontSize: 26, color: "#898781", marginTop: 44 }}>
          Free online solver — LP · MIP · GRG · Evolutionary
        </div>
        <div style={{ fontSize: 26, color: "#898781", marginTop: 8 }}>
          Runs entirely in your browser. Nothing uploaded.
        </div>
        <div
          style={{
            fontSize: 22,
            color: "#52514e",
            marginTop: 56,
            borderTop: "1px solid #2c2c2a",
            paddingTop: 24,
            width: "100%",
            display: "flex",
          }}
        >
          {`built in Connecticut by ${AUTHOR.name}`}
        </div>
      </div>
    ),
    { ...size }
  );
}
