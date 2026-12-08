type SalesOsLogoProps = {
  /** Use on dark/green backgrounds */
  onDark?: boolean;
  height?: number;
};

/** SalesOS mark: green S badge + yellow auto accent + wordmark */
export default function SalesOsLogo({ onDark = false, height = 28 }: SalesOsLogoProps) {
  const word = onDark ? "#ffffff" : "#141414";
  const os = onDark ? "#f5d547" : "#1f7a3a";

  return (
    <span
      data-rubber=""
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: Math.round(height * 0.32),
        height,
        lineHeight: 1,
        userSelect: "none",
      }}
      aria-label="SalesOS"
    >
      <svg
        width={height}
        height={height}
        viewBox="0 0 40 40"
        fill="none"
        aria-hidden
      >
        {/* Green badge */}
        <rect x="0" y="0" width="40" height="40" rx="10" fill="#1f7a3a" />
        {/* White S */}
        <path
          d="M26.2 13.2c-.9-1.5-2.6-2.4-4.7-2.4-3.1 0-5.2 1.7-5.2 4.1 0 2.2 1.6 3.4 4.6 4.1l1.5.35c1.9.45 2.7 1 2.7 2.05 0 1.35-1.25 2.25-3.15 2.25-1.7 0-3-.7-3.7-1.95l-2.55 1.45c1.15 2.2 3.45 3.4 6.3 3.4 3.55 0 6-1.85 6-4.55 0-2.35-1.55-3.6-4.7-4.35l-1.55-.35c-1.7-.4-2.5-.9-2.5-1.9 0-1.15 1.1-1.95 2.75-1.95 1.4 0 2.45.55 3 1.65l2.5-1.25z"
          fill="#fff"
        />
        {/* Yellow auto icon badge */}
        <circle cx="31.5" cy="31.5" r="8.2" fill="#f5d547" />
        <circle cx="31.5" cy="31.5" r="8.2" stroke="#1f7a3a" strokeWidth="1.6" />
        {/* Auto / play triangle */}
        <path d="M29.2 27.8v7.4l6.4-3.7-6.4-3.7z" fill="#122016" />
      </svg>
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontSize: Math.round(height * 0.72),
          fontWeight: 800,
          letterSpacing: "-0.04em",
          color: word,
        }}
      >
        Sales
        <span style={{ color: os }}>OS</span>
      </span>
    </span>
  );
}
