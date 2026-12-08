"use client";

import type { CSSProperties, ReactNode, MouseEvent } from "react";

type OpenKind = "overlay" | "panel" | "drawer" | "drawer-left" | "dropdown" | "pop" | "fade";

/**
 * Marks a surface so it plays the global open animation from globals.css
 * (`[data-open="…"]`). Use on modals, drawers, menus, and popovers.
 */
export function SmoothOpen({
  kind,
  children,
  className = "",
  style,
  onClick,
  role,
  "aria-modal": ariaModal,
  "aria-labelledby": ariaLabelledBy,
}: {
  kind: OpenKind;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  onClick?: (e: MouseEvent<HTMLDivElement>) => void;
  role?: string;
  "aria-modal"?: boolean | "true" | "false";
  "aria-labelledby"?: string;
}) {
  return (
    <div
      data-open={kind}
      className={className}
      style={style}
      onClick={onClick}
      role={role}
      aria-modal={ariaModal}
      aria-labelledby={ariaLabelledBy}
    >
      {children}
    </div>
  );
}

/** Full-screen dimmed backdrop + centered panel — the usual modal shell. */
export function SmoothModalShell({
  children,
  onClose,
  panelStyle,
  panelClassName = "",
  zIndex = 100,
}: {
  children: ReactNode;
  onClose?: () => void;
  panelStyle?: CSSProperties;
  panelClassName?: string;
  zIndex?: number;
}) {
  return (
    <SmoothOpen
      kind="overlay"
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", zIndex }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div data-open="panel" className={panelClassName} style={panelStyle} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </SmoothOpen>
  );
}
