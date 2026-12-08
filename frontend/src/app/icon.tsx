import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/** Tab favicon — green S badge + yellow accent (matches SalesOsLogo). */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1f7a3a",
          borderRadius: 8,
          position: "relative",
        }}
      >
        <div
          style={{
            color: "#fff",
            fontSize: 20,
            fontWeight: 800,
            fontFamily: "system-ui, sans-serif",
            lineHeight: 1,
            marginTop: -1,
          }}
        >
          S
        </div>
        <div
          style={{
            position: "absolute",
            right: 1,
            bottom: 1,
            width: 11,
            height: 11,
            borderRadius: 999,
            background: "#f5d547",
            border: "1.5px solid #1f7a3a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 0,
              height: 0,
              borderTop: "3px solid transparent",
              borderBottom: "3px solid transparent",
              borderLeft: "5px solid #122016",
              marginLeft: 1,
            }}
          />
        </div>
      </div>
    ),
    { ...size },
  );
}
