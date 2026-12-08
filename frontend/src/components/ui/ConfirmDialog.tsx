"use client";
import { useEffect, useRef } from "react";
import { useAppStore } from "@/store/useAppStore";
import { IconAlertTriangle, IconHelpCircle } from "@tabler/icons-react";
import Button from "@/components/ui/Button";

/**
 * In-app replacement for window.confirm. One instance per shell (next to
 * <ToastContainer />); callers use `await askConfirm({...})` from the store.
 */
export default function ConfirmDialog() {
  const { confirmRequest, resolveConfirm } = useAppStore();
  const footer = useRef<HTMLDivElement>(null);

  const open = !!confirmRequest;
  const danger = confirmRequest?.danger ?? false;

  // Enter goes ahead, Escape backs out - same reflexes the native dialog had.
  useEffect(() => {
    if (!open) return;
    footer.current?.querySelector<HTMLButtonElement>("[data-confirm]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); resolveConfirm(false); }
      if (e.key === "Enter") { e.preventDefault(); resolveConfirm(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, resolveConfirm]);

  if (!confirmRequest) return null;

  return (
    <div
      data-open="overlay"
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", zIndex: 1000 }}
      onClick={(e) => e.target === e.currentTarget && resolveConfirm(false)}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div
        data-open="panel"
        className="rounded-[14px] overflow-hidden border flex flex-col"
        style={{
          background: "var(--color-bg2)",
          borderColor: "rgba(0,0,0,0.15)",
          boxShadow: "0 16px 48px rgba(0,0,0,0.18), 0 4px 12px rgba(0,0,0,0.08)",
          width: 400,
          maxWidth: "95vw",
        }}
      >
        <div className="flex gap-3 px-5 pt-5 pb-4">
          <span
            className="flex items-center justify-center shrink-0"
            style={{
              width: 34,
              height: 34,
              borderRadius: "var(--radius-md)",
              background: danger ? "var(--color-red-bg)" : "var(--color-blue-bg)",
              color: danger ? "var(--color-red)" : "var(--color-blue)",
            }}
          >
            {danger ? <IconAlertTriangle size={17} /> : <IconHelpCircle size={17} />}
          </span>
          <div className="flex-1 min-w-0" style={{ paddingTop: 2 }}>
            <p
              id="confirm-title"
              className="text-[14px] font-semibold m-0"
              style={{ color: "var(--color-text)", lineHeight: 1.45 }}
            >
              {confirmRequest.title}
            </p>
            {confirmRequest.message && (
              <p
                className="text-[13px] m-0"
                style={{ color: "var(--color-text3)", lineHeight: 1.55, marginTop: 6, whiteSpace: "pre-line" }}
              >
                {confirmRequest.message}
              </p>
            )}
          </div>
        </div>

        <div
          ref={footer}
          className="flex items-center justify-end gap-2 px-5 py-3 border-t"
          style={{ borderColor: "rgba(0,0,0,0.1)", background: "var(--color-bg)" }}
        >
          <Button variant="secondary" size="sm" onClick={() => resolveConfirm(false)}>
            {confirmRequest.cancelLabel ?? "Cancel"}
          </Button>
          <Button
            data-confirm
            variant={danger ? "danger" : "primary"}
            size="sm"
            onClick={() => resolveConfirm(true)}
          >
            {confirmRequest.confirmLabel ?? "Confirm"}
          </Button>
        </div>
      </div>
    </div>
  );
}
