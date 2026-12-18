"use client";
import { useState } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { useAppStore } from "@/store/useAppStore";

/**
 * A stored error (on a call, a lead, a schedule run) in plain words.
 * The original text is one click away ("details") for support.
 */
export default function FriendlyErrorText({ raw, className, compact }: { raw?: string | null; className?: string; compact?: boolean }) {
  const isSuperadmin = useAppStore((s) => s.isSuperadmin);
  const [open, setOpen] = useState(false);
  if (!raw) return null;
  const f = friendlyError(raw, { isAdmin: !!isSuperadmin });
  if (!f.technical) return <span className={className}>{raw}</span>;
  const text = compact ? f.title : [f.title, f.message, f.fix].filter(Boolean).join(". ").replace(/\.\./g, ".");
  return (
    <span className={className} title={compact ? `${f.message} ${f.fix ?? ""}`.trim() : undefined}>
      {text}
      {!compact && isSuperadmin && (
        <>
          {" "}
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
            className="underline border-none bg-transparent p-0 cursor-pointer opacity-70"
            style={{ color: "inherit", font: "inherit" }}
          >
            {open ? "hide details" : "details"}
          </button>
          {open && <span className="block mt-1 font-mono text-[11px] break-words opacity-80">{f.technical}</span>}
        </>
      )}
    </span>
  );
}
