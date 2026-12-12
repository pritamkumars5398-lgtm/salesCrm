"use client";
import { friendlyErrorLine, friendlyRunDetail } from "@/lib/friendly-error";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  IconLoader2, IconChevronDown, IconChevronUp, IconX, IconVolume, IconVolumeOff, IconClock,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";

type LeadState = "queued" | "working" | "contacted" | "not_reached" | "failed" | "skipped";

interface LiveRun {
  _id: string;
  jobId: string;
  jobName: string;
  action: string;
  trigger: "schedule" | "manual";
  status: "running" | "done" | "failed" | "stopped";
  detail: string;
  doing: string;
  live: boolean;
  startedAt: string;
  finishedAt?: string;
  campaign: { status: string; total: number; sent: number; failed: number; skipped: number } | null;
  leads: { _id: string; name: string; contact: string; state: LeadState; what: string; error: string }[];
}

const ACTION_LABEL: Record<string, string> = {
  call_leads: "Call leads",
  start_outreach: "Start outreach",
  sync_apify: "Sync lead sources",
  sync_and_contact: "Sync, then contact",
  send_report: "Send report",
  pause_agent: "Pause agent",
  resume_agent: "Resume agent",
};

const STATE_STYLE: Record<LeadState, { label: string; color: string }> = {
  working: { label: "Working", color: "#6366f1" },
  queued: { label: "Queued", color: "#94a3b8" },
  contacted: { label: "Dialled / sent", color: "#10b981" },
  not_reached: { label: "Not reached", color: "#f59e0b" },
  failed: { label: "Failed", color: "#ef4444" },
  skipped: { label: "Skipped", color: "#f59e0b" },
};

const SOUND_KEY = "scheduleRunSound";

/** Short two-note chime made in the browser (no audio file). */
function playStartChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    void ctx.resume();
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* sound is best-effort */
  }
}

function runStatus(r: LiveRun): { label: string; color: string } {
  if (r.live) return { label: "Running", color: "#6366f1" };
  if (r.status === "stopped") return { label: "Stopped", color: "#f59e0b" };
  if (r.status === "failed") return { label: "Failed", color: "#ef4444" };
  return { label: "Finished", color: "#10b981" };
}

function progress(r: LiveRun): { done: number; total: number } {
  if (r.campaign) {
    return { done: r.campaign.sent + r.campaign.failed + r.campaign.skipped, total: r.campaign.total };
  }
  const total = r.leads.length;
  const done = r.leads.filter((l) => l.state !== "queued" && l.state !== "working").length;
  return { done, total };
}

/**
 * Floating bottom-right panel: every schedule run that is going on right now
 * (and ones that just ended), what it is doing, and each lead's result.
 * Plays a chime when a run starts.
 */
export default function ScheduleRunDock() {
  const activeAgent = useAppStore((s) => s.activeAgent);
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [sound, setSound] = useState(true);
  const seen = useRef<Set<string> | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSound(localStorage.getItem(SOUND_KEY) !== "off");
  }, []);

  const { data } = useQuery({
    queryKey: ["cron-live", activeAgent?._id],
    queryFn: () => crmFetch(`/api/crons/live?agentId=${activeAgent!._id}`).then((r) => (r.ok ? r.json() : [])) as Promise<LiveRun[]>,
    enabled: !!activeAgent,
    // Fast while something runs; slower just to notice new runs starting.
    refetchInterval: (q) => ((q.state.data as LiveRun[] | undefined)?.some((r) => r.live) ? 2500 : 8000),
  });

  // Reset what we've seen when switching workspace (no chime for old runs).
  useEffect(() => {
    seen.current = null;
  }, [activeAgent?._id]);

  // Chime + open the panel when a new run starts.
  useEffect(() => {
    if (!data) return;
    if (seen.current === null) {
      seen.current = new Set(data.map((r) => r._id));
      return;
    }
    const fresh = data.filter((r) => r.live && !seen.current!.has(r._id));
    data.forEach((r) => seen.current!.add(r._id));
    if (fresh.length) {
      setOpen(true);
      if (sound) playStartChime();
    }
  }, [data, sound]);

  const runs = (data ?? []).filter((r) => !hidden.has(r._id));

  // Lift the toasts above the panel while it's on screen.
  useEffect(() => {
    const root = document.documentElement;
    const h = runs.length && boxRef.current ? boxRef.current.offsetHeight + 12 : 0;
    root.style.setProperty("--run-dock-offset", `${h}px`);
    return () => root.style.setProperty("--run-dock-offset", "0px");
  });

  if (!activeAgent || runs.length === 0) return null;

  const liveCount = runs.filter((r) => r.live).length;
  const first = runs[0];

  function toggleSound() {
    const next = !sound;
    setSound(next);
    localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    if (next) playStartChime();
  }

  return (
    <div
      ref={boxRef}
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[80] w-[380px] max-w-[calc(100vw-2.5rem)] rounded-2xl border border-bg4 bg-bg2 shadow-xl"
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-bg4">
        {liveCount > 0 ? (
          <IconLoader2 size={15} className="animate-spin" style={{ color: "#6366f1" }} />
        ) : (
          <IconClock size={15} style={{ color: "var(--color-text3)" }} />
        )}
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex-1 min-w-0 text-left">
          <div className="text-[12.5px] font-semibold text-text truncate">
            {liveCount > 0 ? `${liveCount} schedule${liveCount > 1 ? "s" : ""} running` : "Schedule finished"}
          </div>
          {!open && <div className="text-[11.5px] text-text2 truncate">{first.jobName}: {first.doing}</div>}
        </button>
        <button type="button" onClick={toggleSound} title={sound ? "Mute start sound" : "Play a sound when a schedule starts"} className="p-1 rounded hover:bg-bg3 text-text3">
          {sound ? <IconVolume size={14} /> : <IconVolumeOff size={14} />}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} title={open ? "Collapse" : "Expand"} className="p-1 rounded hover:bg-bg3 text-text3">
          {open ? <IconChevronDown size={14} /> : <IconChevronUp size={14} />}
        </button>
        {liveCount === 0 && (
          <button
            type="button"
            onClick={() => setHidden(new Set([...hidden, ...runs.map((r) => r._id)]))}
            title="Close"
            className="p-1 rounded hover:bg-bg3 text-text3"
          >
            <IconX size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="max-h-[55vh] overflow-auto">
          {runs.map((r) => {
            const st = runStatus(r);
            const p = progress(r);
            const pct = p.total ? Math.round((p.done / p.total) * 100) : r.live ? 5 : 100;
            return (
              <div key={r._id} className="px-3.5 py-3 border-b border-bg4 last:border-b-0">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[12.5px] font-semibold text-text truncate">{r.jobName}</div>
                    <div className="text-[11px] text-text3">
                      {ACTION_LABEL[r.action] ?? r.action} · {r.trigger === "manual" ? "Run by hand" : "Scheduled"}
                    </div>
                  </div>
                  <span className="text-[11px] font-bold" style={{ color: st.color }}>{st.label}</span>
                  {!r.live && (
                    <button type="button" onClick={() => setHidden(new Set([...hidden, r._id]))} title="Hide" className="p-0.5 rounded hover:bg-bg3 text-text3">
                      <IconX size={12} />
                    </button>
                  )}
                </div>

                <p className="mt-1.5 text-[12px] text-text leading-snug">{r.live ? friendlyRunDetail(r.doing) : friendlyRunDetail(r.detail)}</p>

                {(p.total > 0 || r.live) && (
                  <div className="mt-2">
                    <div className="flex justify-between text-[10.5px] text-text3">
                      <span>{p.total ? `${p.done}/${p.total} leads done` : "Starting…"}</span>
                      {p.total > 0 && <span>{pct}%</span>}
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg4">
                      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: r.live ? "#6366f1" : st.color }} />
                    </div>
                  </div>
                )}

                {r.leads.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {r.leads.slice(0, 8).map((l) => {
                      const ls = STATE_STYLE[l.state] ?? STATE_STYLE.queued;
                      return (
                        <li key={l._id} className="flex items-center gap-2 text-[11.5px]">
                          {l.state === "working" ? (
                            <IconLoader2 size={11} className="animate-spin flex-shrink-0" style={{ color: ls.color }} />
                          ) : (
                            <span className="h-1.5 w-1.5 rounded-full flex-shrink-0" style={{ background: ls.color }} />
                          )}
                          <span className="text-text truncate flex-1" title={l.contact}>{l.name}</span>
                          <span className="text-text3 truncate max-w-[45%]" title={l.error ? friendlyErrorLine(l.error) : l.what}>
                            {l.what || ls.label}
                          </span>
                        </li>
                      );
                    })}
                    {r.leads.length > 8 && <li className="text-[11px] text-text3">+{r.leads.length - 8} more</li>}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => router.push(`/crons/${activeAgent._id}`)}
                  className="mt-2 text-[11.5px] font-semibold"
                  style={{ color: "var(--color-accent2)" }}
                >
                  Open run history →
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
