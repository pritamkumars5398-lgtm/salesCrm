"use client";
import { ErrorAlertView } from "@/components/ui/ErrorAlert";
import { friendlyError } from "@/lib/friendly-error";
import { useAppStore } from "@/store/useAppStore";

/** Centered alert shown when a "Call selected" run stops (same look as every app alert). */
export default function CallStopAlert({ reason, done, total, onClose }: {
  reason: string;
  done?: number;
  total?: number;
  onClose: () => void;
}) {
  const isSuperadmin = useAppStore((s) => s.isSuperadmin);
  const error = friendlyError(reason, { isAdmin: !!isSuperadmin });
  const shown = error.message ? error : { ...error, title: "Calling stopped", message: reason, technical: "" };
  return (
    <ErrorAlertView
      error={{ ...shown, fix: shown.fix ? `${shown.fix} Then press Call selected again.` : "Fix the problem above, then press Call selected again." }}
      eyebrow="Calling stopped"
      note={typeof done === "number" && typeof total === "number" && total > 0 ? `${done} of ${total} leads called before it stopped. The rest were not called.` : undefined}
      onClose={onClose}
    />
  );
}
