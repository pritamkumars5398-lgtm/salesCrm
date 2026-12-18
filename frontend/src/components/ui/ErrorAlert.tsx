"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconAlertTriangleFilled, IconChevronDown, IconChevronUp, IconX } from "@tabler/icons-react";
import Button from "@/components/ui/Button";
import { useAppStore } from "@/store/useAppStore";
import type { FriendlyError } from "@/lib/friendly-error";

/**
 * Centered red alert for problems that block work until someone fixes them
 * (AI voice, phone line, WhatsApp / email setup, credits). Plain words first,
 * the raw error folded under "Technical details".
 */
export function ErrorAlertView({ error, eyebrow, note, onClose }: {
  error: FriendlyError;
  eyebrow?: string;
  note?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const agentId = useAppStore((s) => s.activeAgent?._id);
  const isSuperadmin = useAppStore((s) => s.isSuperadmin);
  const [showDetails, setShowDetails] = useState(false);
  const footer = useRef<HTMLDivElement>(null);
  const href = error.action && agentId ? error.action.href.replace("{agent}", agentId) : null;

  useEffect(() => {
    footer.current?.querySelector<HTMLButtonElement>("[data-ok]")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.55)", zIndex: 1000 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="error-alert-title"
    >
      <div
        className="rounded-[16px] overflow-hidden border flex flex-col"
        style={{
          background: "var(--color-bg2)",
          borderColor: "rgba(0,0,0,0.12)",
          boxShadow: "0 20px 56px rgba(0,0,0,0.22), 0 4px 12px rgba(0,0,0,0.08)",
          width: 440,
          maxWidth: "95vw",
        }}
      >
        <div className="relative flex flex-col items-center text-center px-6 pt-6 pb-4" style={{ background: "var(--color-red-bg)" }}>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 p-1 rounded-md border-none cursor-pointer"
            style={{ background: "transparent", color: "var(--color-text3)" }}
          >
            <IconX size={16} />
          </button>
          <span
            className="flex items-center justify-center"
            style={{ width: 52, height: 52, borderRadius: 999, background: "var(--color-bg2)", color: "var(--color-red)", boxShadow: "0 0 0 6px rgba(239,68,68,0.12)" }}
          >
            <IconAlertTriangleFilled size={26} />
          </span>
          {eyebrow && (
            <p className="text-[11px] uppercase tracking-widest m-0 mt-3" style={{ color: "var(--color-red)", fontWeight: 500 }}>{eyebrow}</p>
          )}
          <p id="error-alert-title" className={`text-[17px] m-0 ${eyebrow ? "mt-1" : "mt-3"}`} style={{ color: "var(--color-text)", fontWeight: 500 }}>
            {error.title}
          </p>
          {note && <p className="text-[12.5px] m-0 mt-1" style={{ color: "var(--color-text)" }}>{note}</p>}
        </div>

        <div className="flex flex-col gap-3 px-6 py-4">
          {error.message && (
            <div>
              <p className="text-[12px] m-0" style={{ color: "var(--color-text3)" }}>What happened</p>
              <p className="text-[13.5px] m-0 mt-0.5" style={{ color: "var(--color-text)", lineHeight: 1.5 }}>{error.message}</p>
            </div>
          )}
          {error.fix && (
            <div>
              <p className="text-[12px] m-0" style={{ color: "var(--color-text3)" }}>What to do</p>
              <p className="text-[13.5px] m-0 mt-0.5" style={{ color: "var(--color-text)", lineHeight: 1.5 }}>{error.fix}</p>
            </div>
          )}
          {isSuperadmin && error.technical && (
            <div>
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] border-none p-0 cursor-pointer"
                style={{ background: "transparent", color: "var(--color-text3)" }}
              >
                {showDetails ? <IconChevronUp size={13} /> : <IconChevronDown size={13} />} Technical details
              </button>
              {showDetails && (
                <p className="text-[11.5px] m-0 mt-1.5 rounded-lg px-2.5 py-2 break-words font-mono" style={{ background: "var(--color-bg3)", color: "var(--color-text)" }}>
                  {error.technical}
                </p>
              )}
            </div>
          )}
        </div>

        <div ref={footer} className="flex items-center justify-end gap-2 px-6 py-3 border-t" style={{ borderColor: "rgba(0,0,0,0.08)", background: "var(--color-bg)" }}>
          {href && error.action ? (
            <>
              <Button variant="secondary" size="sm" onClick={onClose}>Close</Button>
              <Button data-ok variant="danger" size="sm" onClick={() => { onClose(); router.push(href); }}>{error.action.label}</Button>
            </>
          ) : (
            <Button data-ok variant="danger" size="sm" onClick={onClose}>OK</Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** The one app-wide alert, fed by showToast(…, "error") for blocking errors. */
export default function ErrorAlert() {
  const errorAlert = useAppStore((s) => s.errorAlert);
  const closeErrorAlert = useAppStore((s) => s.closeErrorAlert);
  if (!errorAlert) return null;
  return <ErrorAlertView error={errorAlert.error} eyebrow={errorAlert.eyebrow} onClose={closeErrorAlert} />;
}
