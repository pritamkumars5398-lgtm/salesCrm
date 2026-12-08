import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Apple touch icon — green S badge + yellow accent. */
export default function AppleIcon() {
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
          borderRadius: 40,
          position: "relative",
        }}
      >
        <div
          style={{
            color: "#fff",
            fontSize: 110,
            fontWeight: 800,
            fontFamily: "system-ui, sans-serif",
            lineHeight: 1,
          }}
        >
          S
        </div>
        <div
          style={{
            position: "absolute",
            right: 14,
            bottom: 14,
            width: 52,
            height: 52,
            borderRadius: 999,
            background: "#f5d547",
            border: "5px solid #1f7a3a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 0,
              height: 0,
              borderTop: "12px solid transparent",
              borderBottom: "12px solid transparent",
              borderLeft: "20px solid #122016",
              marginLeft: 4,
            }}
          />
        </div>
      </div>
    ),
    { ...size },
  );
}
