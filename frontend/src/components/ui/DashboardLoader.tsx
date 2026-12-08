"use client";

type DashboardLoaderProps = {
  label?: string;
  fullScreen?: boolean;
};

/** Full-screen SalesOS dashboard boot loader */
export default function DashboardLoader({
  label = "Loading your dashboard...",
  fullScreen = true,
}: DashboardLoaderProps) {
  return (
    <div
      style={{
        display: "flex",
        height: fullScreen ? "100vh" : "100%",
        width: "100%",
        alignItems: "center",
        justifyContent: "center",
        background: "#0a0f0d",
        color: "#9ca3af",
        fontFamily: "var(--font-sans)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
        }}
      >
        <div
          className="salesos-dash-spinner"
          aria-hidden
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "3.5px solid #1b2b24",
            borderTopColor: "#8ee39e",
            borderRightColor: "#8ee39e",
            animation: "salesosDashSpin 0.85s linear infinite",
          }}
        />
        <p
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 500,
            letterSpacing: "0.01em",
            color: "#9ca3af",
          }}
        >
          {label}
        </p>
      </div>
      <style>{`
        @keyframes salesosDashSpin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
