"use client";
import { crmFetch } from "@/lib/api/client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconClock, IconPlus, IconTrash, IconToggleRight, IconToggleLeft,
  IconPlayerPlay, IconRefresh, IconMail, IconRobot, IconChartBar, IconBolt, IconPencil, IconCheck, IconAlertTriangle, IconX,
  IconChevronDown, IconChevronUp, IconPhone,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { CronJob } from "@/store/types";
import CronRunsPanel from "@/components/crons/CronRunsPanel";
import NextRunCountdown from "@/components/crons/NextRunCountdown";
import { formatDistanceToNow } from "date-fns";
import ScheduleBuilder, { buildCron, parseCron, describeCron, type ScheduleState } from "@/components/crons/ScheduleBuilder";

const DEFAULT_SCHEDULE: ScheduleState = {
  frequency: "weekdays",
  time: "09:00",
  weekdays: [1],
  dayOfMonth: 1,
  customCron: "",
};

const BATCH_CHIPS = [5, 10, 25, 50];
const BATCH_ACTIONS = new Set(["start_outreach", "sync_and_contact", "call_leads"]);

const ACTION_OPTIONS = [
  { value: "call_leads",     label: "Call leads",         Icon: IconPhone,       color: "#f5a623" },
  { value: "start_outreach", label: "Start outreach",     Icon: IconPlayerPlay,  color: "#22c97a" },
  { value: "sync_apify",     label: "Sync lead sources (no contact)", Icon: IconRefresh, color: "#4dabf7" },
  { value: "sync_and_contact", label: "Sync, then contact new leads", Icon: IconRefresh,  color: "#22c97a" },
  { value: "send_report",    label: "Send report",        Icon: IconMail,        color: "#f5a623" },
  { value: "pause_agent",    label: "Pause agent",        Icon: IconRobot,       color: "#ff6b6b" },
  { value: "resume_agent",   label: "Resume agent",       Icon: IconRobot,       color: "#22c97a" },
];

type FormState = { name: string; action: string; batchSize: number };

const DEFAULT_FORM: FormState = { name: "", action: "call_leads", batchSize: 10 };

type Preset = {
  id: string;
  label: string;
  hint: string;
  form: FormState;
  schedule: ScheduleState;
};

const PRESETS: Preset[] = [
  {
    id: "weekday-call-10",
    label: "Weekday calls ×10",
    hint: "Mon–Fri 10:00 IST",
    form: { name: "Weekday morning calls", action: "call_leads", batchSize: 10 },
    schedule: { frequency: "weekdays", time: "10:00", weekdays: [1], dayOfMonth: 1, customCron: "" },
  },
  {
    id: "daily-outreach-25",
    label: "Daily outreach ×25",
    hint: "Every day 09:00 IST",
    form: { name: "Daily morning outreach", action: "start_outreach", batchSize: 25 },
    schedule: { frequency: "daily", time: "09:00", weekdays: [1], dayOfMonth: 1, customCron: "" },
  },
  {
    id: "evening-scrape-20",
    label: "Evening scrape ×20",
    hint: "Every day 18:00 IST",
    form: { name: "Evening scrape & contact", action: "sync_and_contact", batchSize: 20 },
    schedule: { frequency: "daily", time: "18:00", weekdays: [1], dayOfMonth: 1, customCron: "" },
  },
];

function getActionCfg(action: string) {
  return ACTION_OPTIONS.find((a) => a.value === action) ?? ACTION_OPTIONS[0];
}

function clampBatch(n: number) {
  if (!Number.isFinite(n)) return 10;
  return Math.min(100, Math.max(1, Math.round(n)));
}

function BatchSizePicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>
        Each run contacts up to
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {BATCH_CHIPS.map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer transition-colors"
              style={{
                background: active ? "rgba(31,122,58,0.12)" : "var(--color-bg3)",
                borderColor: active ? "var(--color-primary)" : "var(--color-bg4)",
                color: active ? "var(--color-primary)" : "var(--color-text2)",
              }}
            >
              {n}
            </button>
          );
        })}
        <input
          type="number"
          min={1}
          max={100}
          className="w-[72px] bg-bg2 border border-bg4 rounded-lg px-2 py-1.5 text-text text-[12.5px] outline-none focus:border-indigo-600"
          value={value}
          onChange={(e) => onChange(clampBatch(parseInt(e.target.value || "1", 10)))}
          title="Custom batch size (1–100)"
        />
        <span className="text-[11.5px] text-text3">leads</span>
      </div>
    </div>
  );
}

export default function Crons() {
  const { activeAgent, cronJobs, setCronJobs, addCronJob, updateCronJob, removeCronJob, showToast } = useAppStore();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [schedule, setSchedule] = useState<ScheduleState>(DEFAULT_SCHEDULE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormState>(DEFAULT_FORM);
  const [editSchedule, setEditSchedule] = useState<ScheduleState>(DEFAULT_SCHEDULE);
  const [deleteTarget, setDeleteTarget] = useState<CronJob | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const didAutoExpand = useRef(false);

  const queryClient = useQueryClient();
  const cronsKey = ["crons", activeAgent?._id];

  const { data, isLoading: loading } = useQuery({
    queryKey: cronsKey,
    queryFn: () => crmFetch(`/api/crons?agentId=${activeAgent!._id}`).then((r) => r.json()),
    enabled: !!activeAgent,
  });
  useEffect(() => { if (data) setCronJobs(data); }, [data, setCronJobs]);
  // Open history once for the first schedule that already has runs.
  useEffect(() => {
    if (!data || !Array.isArray(data) || didAutoExpand.current) return;
    const withRuns = data.find((j: CronJob) => (j.runCount ?? 0) > 0);
    if (withRuns) {
      setExpandedId(withRuns._id);
      didAutoExpand.current = true;
    }
  }, [data]);
  useEffect(() => { didAutoExpand.current = false; }, [activeAgent?._id]);
  const refreshJobs = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["crons", activeAgent?._id] });
    queryClient.invalidateQueries({ queryKey: ["cron-runs"] });
  }, [queryClient, activeAgent?._id]);
  // Whether anything is triggering schedules (server.js ticks every minute).
  const { data: scheduler } = useQuery({
    queryKey: ["scheduler-status"],
    queryFn: () => crmFetch("/api/crons/scheduler").then((r) => r.json()) as Promise<{ alive: boolean; lastTickAt: string | null }>,
    refetchInterval: 30000,
  });

  // Mutations below update the store optimistically; this keeps the query cache
  // from serving a stale list back on the next visit.
  function invalidateCrons() {
    queryClient.invalidateQueries({ queryKey: ["crons", activeAgent?._id] });
  }

  function applyPreset(p: Preset) {
    setForm(p.form);
    setSchedule(p.schedule);
    setShowForm(true);
  }

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: "var(--color-bg2)" }}>
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-4 border-indigo-500/20 border-t-indigo-500 animate-spin" />
          <div className="text-[13px] font-semibold tracking-wide text-text3">Loading schedules...</div>
        </div>
      </div>
    );
  }

  async function createJob() {
    if (!activeAgent || !form.name.trim()) return;
    if (schedule.frequency === "weekly" && schedule.weekdays.length === 0) {
      showToast("Pick at least one day for the schedule.", "error");
      return;
    }
    const cronExpression = buildCron(schedule);
    if (!cronExpression.trim()) {
      showToast("Pick a valid schedule.", "error");
      return;
    }

    const startsEnabled = activeAgent.status !== "inactive";

    const res = await crmFetch("/api/crons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: activeAgent._id,
        name: form.name.trim(),
        cronExpression,
        action: form.action,
        batchSize: clampBatch(form.batchSize),
        enabled: startsEnabled,
      }),
    });
    const job = await res.json().catch(() => null);
    if (!res.ok || !job || !job._id) {
      showToast(job?.error ?? "Failed to save schedule - please try again.", "error");
      return;
    }
    addCronJob(job);
    invalidateCrons();
    setShowForm(false);
    setForm(DEFAULT_FORM);
    setSchedule(DEFAULT_SCHEDULE);
    if (startsEnabled) {
      showToast("Schedule created — it will run at the next scheduled time");
    } else {
      showToast("Schedule saved — it will turn on automatically when you publish");
    }
  }

  async function toggleJob(job: CronJob) {
    if (activeAgent?.status === "inactive" && !job.enabled) {
      showToast("Cannot enable schedules when the agent is unpublished. Please publish the agent from the top bar first.", "error");
      return;
    }
    const res = await crmFetch(`/api/crons/${job._id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !job.enabled }),
    });
    const updated = await res.json().catch(() => null);
    if (!res.ok) {
      showToast(updated?.error ?? "Couldn't update schedule", "error");
      return;
    }
    updateCronJob(job._id, { enabled: !job.enabled, nextRunAt: updated?.nextRunAt });
    invalidateCrons();
    showToast(job.enabled ? "Schedule paused" : "Schedule enabled");
  }

  async function deleteJob(resetLeads: boolean) {
    if (!deleteTarget) return;
    const url = `/api/crons/${deleteTarget._id}?resetLeads=${resetLeads}`;
    const res = await fetch(url, { method: "DELETE" });
    const data = await res.json();
    removeCronJob(deleteTarget._id);
    invalidateCrons();
    setDeleteTarget(null);
    if (resetLeads && data.resetCount > 0) {
      showToast(`Schedule deleted · ${data.resetCount} lead(s) reset to New`, "success");
    } else {
      showToast("Schedule deleted");
    }
  }

  type CallCheck = { state: "ready" | "stop" | "wait"; reason?: string; checks: { name: string; ok: boolean; detail?: string }[] };
  const [callCheck, setCallCheck] = useState<CallCheck | null>(null);
  const [checkingCalls, setCheckingCalls] = useState(false);
  async function checkCalls() {
    if (!activeAgent) return;
    setCheckingCalls(true);
    try {
      const res = await crmFetch(`/api/crons/call-check?agentId=${activeAgent._id}`);
      setCallCheck(await res.json());
    } catch {
      showToast("Couldn't run the call check", "error");
    } finally {
      setCheckingCalls(false);
    }
  }

  async function runNow(job: CronJob) {
    if (!job.enabled && !window.confirm(`"${job.name}" is switched off. Run it once now anyway?`)) return;
    showToast(`Running "${job.name}" now...`);
    // Open the run panel so the leads show up live while the run works through them.
    setExpandedId(job._id);
    const refreshRuns = setTimeout(() => queryClient.invalidateQueries({ queryKey: ["cron-runs", job._id] }), 1500);
    try {
      const res = await crmFetch(`/api/crons/${job._id}/run`, { method: "POST" });
      const data = await res.json();
      if (data.ok) {
        updateCronJob(job._id, {
          lastRunAt: data.job?.lastRunAt ?? new Date().toISOString(),
          nextRunAt: data.job?.nextRunAt,
          runCount: data.job?.runCount ?? job.runCount + 1,
        });
        showToast(`Done: ${data.detail}`, "success");
      } else {
        showToast(`${/^Not started|stopped/i.test(data.detail ?? "") ? "Stopped" : "Run failed"}: ${data.detail}`, "error");
      }
    } catch {
      showToast("Failed to run schedule", "error");
    } finally {
      clearTimeout(refreshRuns);
      queryClient.invalidateQueries({ queryKey: ["cron-runs", job._id] });
    }
  }

  function startEdit(job: CronJob) {
    const parsed = parseCron(job.cronExpression);
    setEditForm({
      name: job.name,
      action: job.action,
      batchSize: clampBatch(job.batchSize ?? 10),
    });
    setEditSchedule({
      frequency: parsed.frequency,
      time: parsed.time,
      weekdays: parsed.weekdays,
      dayOfMonth: parsed.dayOfMonth,
      customCron: parsed.frequency === "custom" ? job.cronExpression : "",
    });
    setEditingId(job._id);
  }

  async function saveEdit(job: CronJob) {
    if (editSchedule.frequency === "weekly" && editSchedule.weekdays.length === 0) {
      showToast("Pick at least one day for the schedule.", "error");
      return;
    }
    const cronExpression = buildCron(editSchedule);
    if (!editForm.name.trim() || !cronExpression.trim()) {
      showToast("Enter a name and a valid schedule.", "error");
      return;
    }
    const res = await crmFetch(`/api/crons/${job._id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editForm.name.trim(),
        cronExpression,
        action: editForm.action,
        batchSize: clampBatch(editForm.batchSize),
      }),
    });
    const updated = await res.json();
    if (!res.ok) {
      showToast(updated?.error ?? "Couldn't update schedule", "error");
      return;
    }
    updateCronJob(job._id, {
      name: updated.name,
      cronExpression: updated.cronExpression,
      action: updated.action,
      batchSize: updated.batchSize,
      nextRunAt: updated.nextRunAt,
    });
    invalidateCrons();
    setEditingId(null);
    showToast("Schedule updated");
  }

  function describeExpression(expr: string): string {
    return describeCron(expr);
  }

  const showBatchFor = (action: string) => BATCH_ACTIONS.has(action);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-4 mb-5">
        <p className="m-0 text-[13px]" style={{ color: "var(--color-text3)" }}>
          Automate calls and outreach on a schedule (times in IST)
        </p>
        <button className="inline-flex items-center justify-center gap-1.5 px-4 py-[9px] rounded-xl text-[13px] font-semibold bg-gradient-to-br from-indigo-600 to-indigo-500 !border-none !text-white hover:brightness-105 transition-all duration-200 ease-out" onClick={() => setShowForm((v) => !v)}>
          <IconPlus size={15} /> New schedule
        </button>
      </div>

      {/* Call check: the same checks every automated call batch runs before dialling */}
      <div className="mb-4 rounded-xl border px-3.5 py-2.5" style={{ background: "var(--color-bg2)", borderColor: "var(--color-bg4)" }}>
        <div className="flex items-center gap-3">
          <IconPhone size={15} style={{ color: "#f5a623" }} />
          <div className="text-[12.5px] text-text flex-1">
            {callCheck
              ? callCheck.state === "ready"
                ? "Calls are ready - schedules will dial."
                : `${callCheck.state === "wait" ? "Calls wait" : "Calls won't start"}: ${callCheck.reason}`
              : "Schedules check voice, Plivo, credits and calling hours before dialling anyone."}
          </div>
          <button
            type="button"
            onClick={checkCalls}
            disabled={checkingCalls}
            className="text-[12px] font-semibold px-3 py-1.5 rounded-lg border border-bg4 hover:bg-bg3 disabled:opacity-60"
          >
            {checkingCalls ? "Checking…" : "Check calls now"}
          </button>
        </div>
        {callCheck && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {callCheck.checks.map((c) => (
              <span key={c.name} className="inline-flex items-center gap-1 text-[11.5px]" style={{ color: c.ok ? "#10b981" : "#ef4444" }} title={c.detail}>
                {c.ok ? <IconCheck size={12} /> : <IconX size={12} />} {c.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* One-click presets */}
      <div className="flex flex-wrap gap-2 mb-4">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p)}
            className="text-left px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors hover:bg-bg3"
            style={{ background: "var(--color-bg2)", borderColor: "var(--color-bg4)" }}
          >
            <div className="text-[12.5px] font-semibold text-text">{p.label}</div>
            <div className="text-[11px] text-text3 mt-0.5">{p.hint}</div>
          </button>
        ))}
      </div>

      {/* Create form */}
      {showForm && (
        <div
          className="bg-bg2 backdrop-blur-md border border-bg4 rounded-[20px] mb-4 overflow-hidden mb-4"
          style={{ borderColor: "rgba(31,122,58,0.25)", background: "rgba(31,122,58,0.04)" }}
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-bg4 bg-bg2">
            <div className="text-[14.5px] font-bold flex items-center gap-2.5 text-text tracking-tight"><IconClock size={16} style={{ color: "var(--color-accent2)" }} /> New schedule</div>
          </div>
          <div className="px-5 py-5 grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Name</label>
              <input
                className="w-full bg-bg2 border border-bg4 rounded-xl px-3 py-2.5 text-text text-[13.5px] outline-none transition-all duration-200 focus:border-indigo-600 placeholder:text-text3"
                placeholder="e.g. Weekday morning calls"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Action</label>
              <select
                className="w-full bg-bg2 border border-bg4 rounded-xl px-3 py-2.5 text-text text-[13.5px] outline-none transition-all duration-200 focus:border-indigo-600 placeholder:text-text3"
                value={form.action}
                onChange={(e) => setForm((p) => ({ ...p, action: e.target.value }))}
              >
                {ACTION_OPTIONS.map((a) => (
                  <option key={a.value} value={a.value}>{a.label}</option>
                ))}
              </select>
            </div>
            {showBatchFor(form.action) && (
              <div className="col-span-2">
                <BatchSizePicker value={form.batchSize} onChange={(n) => setForm((p) => ({ ...p, batchSize: n }))} />
              </div>
            )}
            <div className="flex flex-col gap-1.5 col-span-2">
              <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Schedule</label>
              <ScheduleBuilder state={schedule} onChange={setSchedule} />
            </div>
          </div>
          <div className="flex justify-end gap-2 px-[18px] pb-4">
            <button className="inline-flex items-center justify-center gap-1.5 px-4 py-[9px] rounded-xl text-[13px] font-semibold border border-bg4 bg-bg2 text-text2 transition-all duration-200 ease-out hover:bg-bg3 !px-3 !py-[7px] !text-xs !rounded-lg" onClick={() => setShowForm(false)}>Cancel</button>
            <button className="inline-flex items-center justify-center gap-1.5 px-4 py-[9px] rounded-xl text-[13px] font-semibold bg-gradient-to-br from-indigo-600 to-indigo-500 !border-none !text-white hover:brightness-105 transition-all duration-200 ease-out !px-3 !py-[7px] !text-xs !rounded-lg" onClick={createJob}>
              <IconClock size={14} /> Create schedule
            </button>
          </div>
        </div>
      )}

      {/* Jobs list */}
      {cronJobs.length === 0 && !showForm && (
        <div
          className="text-center py-16 rounded-[14px] border"
          style={{ background: "var(--color-bg2)", borderColor: "rgba(0,0,0,0.1)" }}
        >
          <IconClock size={36} className="mx-auto mb-3" style={{ color: "var(--color-text3)" }} />
          <p className="text-[14px] font-medium mb-1">No schedules yet</p>
          <p className="text-[12px]" style={{ color: "var(--color-text3)" }}>
            Try a preset above — e.g. weekday calls ×10 — or create your own.
          </p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {cronJobs.map((job) => {
          const actionCfg = getActionCfg(job.action);
          const isEditing = editingId === job._id;
          const batch = clampBatch(job.batchSize ?? 10);
          const showBatch = showBatchFor(job.action);
          return (
            <div
              key={job._id}
              className="rounded-[14px] border overflow-hidden transition-colors"
              style={{
                background: "var(--color-bg2)",
                borderColor: isEditing ? "rgba(31,122,58,0.35)" : job.enabled ? "rgba(0,0,0,0.1)" : "rgba(0,0,0,0.05)",
                opacity: job.enabled ? 1 : 0.6,
              }}
            >
              {/* Card row */}
              <div className="p-4 flex items-center gap-4">
                {/* Action icon */}
                <div
                  className="w-10 h-10 rounded-[10px] flex items-center justify-center flex-shrink-0"
                  style={{ background: `${actionCfg.color}15`, color: actionCfg.color }}
                >
                  <actionCfg.Icon size={18} />
                </div>

                {/* Info - click to see run history and results */}
                <button
                  type="button"
                  onClick={() => setExpandedId(expandedId === job._id ? null : job._id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                  title="Show run history and results"
                >
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-[13.5px] font-semibold">{job.name}</span>
                    {!job.enabled && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold tracking-wide uppercase border border-bg4 bg-bg3 text-text2 text-[10px]">Paused</span>
                    )}
                    {job.enabled && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold tracking-wide uppercase border border-emerald-500/20 bg-emerald-50 text-emerald-600 text-[10px]">Active</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[12px] flex-wrap" style={{ color: "var(--color-text3)" }}>
                    <span className="font-mono">{describeExpression(job.cronExpression)}</span>
                    <span>·</span>
                    <span>{actionCfg.label}</span>
                    {showBatch && (
                      <>
                        <span>·</span>
                        <span className="font-semibold" style={{ color: actionCfg.color }}>Contact up to {batch} leads / run</span>
                      </>
                    )}
                    {job.lastRunAt && (
                      <>
                        <span>·</span>
                        <span>Last run {formatDistanceToNow(new Date(job.lastRunAt), { addSuffix: true })}</span>
                      </>
                    )}
                    {job.nextRunAt && (
                      <>
                        <span>·</span>
                        <NextRunCountdown
                          nextRunAt={job.nextRunAt}
                          enabled={job.enabled}
                          willFire={activeAgent?.status === "active" || job.action === "resume_agent"}
                          schedulerAlive={scheduler?.alive ?? true}
                          onDue={refreshJobs}
                        />
                      </>
                    )}
                  </div>
                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: expandedId === job._id ? "var(--color-primary)" : "var(--color-text3)" }}>
                    {expandedId === job._id ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />}
                    {expandedId === job._id
                      ? "Hide history"
                      : job.runCount > 0
                        ? `History & results · ${job.runCount} run${job.runCount === 1 ? "" : "s"}`
                        : "History & results"}
                  </span>
                </button>

                {/* Stats */}
                <div className="text-right flex-shrink-0">
                  <div className="flex items-center gap-1 text-[11.5px] font-mono mb-0.5" style={{ color: "var(--color-text3)" }}>
                    <IconChartBar size={12} />
                    {job.runCount} run{job.runCount !== 1 ? "s" : ""}
                  </div>
                  <div className="text-[11px]" style={{ color: "var(--color-text3)" }}>
                    {job.cronExpression}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => runNow(job)}
                    title="Run now"
                    className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg !bg-transparent !border-transparent !shadow-none hover:!bg-bg3 hover:!text-text transition-all duration-150"
                    style={{ color: "#f5a623" }}
                  >
                    <IconBolt size={14} /> Run
                  </button>
                  <button
                    onClick={() => isEditing ? setEditingId(null) : startEdit(job)}
                    title="Edit"
                    className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg !bg-transparent !border-transparent !shadow-none hover:!bg-bg3 hover:!text-text transition-all duration-150"
                    style={{ color: isEditing ? "var(--color-primary)" : "var(--color-text3)" }}
                  >
                    <IconPencil size={13} /> {isEditing ? "Cancel" : "Edit"}
                  </button>
                  <button
                    onClick={() => toggleJob(job)}
                    className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg !bg-transparent !border-transparent !shadow-none hover:!bg-bg3 hover:!text-text transition-all duration-150"
                    style={{ color: job.enabled ? "#22c97a" : "var(--color-text3)" }}
                  >
                    {job.enabled ? <IconToggleRight size={16} /> : <IconToggleLeft size={16} />}
                    {job.enabled ? "On" : "Off"}
                  </button>
                  <button
                    onClick={() => setDeleteTarget(job)}
                    className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg !bg-transparent !border-transparent !shadow-none hover:!bg-bg3 hover:!text-text transition-all duration-150"
                    style={{ color: "#ff6b6b" }}
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>

              {expandedId === job._id && !isEditing && (
                <div className="border-t pt-3" style={{ borderColor: "var(--color-bg4)" }}>
                  <CronRunsPanel jobId={job._id} />
                </div>
              )}

              {/* Inline edit form */}
              {isEditing && (
                <div className="border-t px-5 py-5 grid grid-cols-2 gap-4" style={{ borderColor: "rgba(31,122,58,0.15)", background: "rgba(31,122,58,0.03)" }}>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Name</label>
                    <input
                      className="w-full bg-bg2 border border-bg4 rounded-xl px-3 py-2.5 text-text text-[13.5px] outline-none transition-all duration-200 focus:border-indigo-600 placeholder:text-text3"
                      value={editForm.name}
                      onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Action</label>
                    <select
                      className="w-full bg-bg2 border border-bg4 rounded-xl px-3 py-2.5 text-text text-[13.5px] outline-none transition-all duration-200 focus:border-indigo-600"
                      value={editForm.action}
                      onChange={(e) => setEditForm((p) => ({ ...p, action: e.target.value }))}
                    >
                      {ACTION_OPTIONS.map((a) => (
                        <option key={a.value} value={a.value}>{a.label}</option>
                      ))}
                    </select>
                  </div>
                  {showBatchFor(editForm.action) && (
                    <div className="col-span-2">
                      <BatchSizePicker value={editForm.batchSize} onChange={(n) => setEditForm((p) => ({ ...p, batchSize: n }))} />
                    </div>
                  )}
                  <div className="flex flex-col gap-1.5 col-span-2">
                    <label className="text-[11.5px] font-medium" style={{ color: "var(--color-text2)" }}>Schedule</label>
                    <ScheduleBuilder state={editSchedule} onChange={setEditSchedule} />
                  </div>
                  <div className="col-span-2 flex justify-end gap-2">
                    <button
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-[7px] rounded-lg text-xs font-semibold border border-bg4 bg-bg2 text-text2 hover:bg-bg3 transition-all"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-[7px] rounded-lg text-xs font-semibold text-white hover:brightness-105 transition-all"
                      style={{ background: "linear-gradient(135deg,var(--color-primary),var(--color-primary-light))", border: "none" }}
                      onClick={() => saveEdit(job)}
                    >
                      <IconCheck size={13} /> Save changes
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div
          data-open="overlay" className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.4)", backdropFilter: "blur(4px)" }}
          onClick={() => setDeleteTarget(null)}
        >
          <div
            data-open="panel"
            className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-4 shadow-2xl"
            style={{ background: "var(--color-bg2)", border: "1px solid var(--color-bg4)" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: "rgba(255,107,107,0.1)" }}>
                  <IconAlertTriangle size={20} style={{ color: "#ff6b6b" }} />
                </div>
                <div>
                  <p className="text-[14px] font-semibold" style={{ color: "var(--color-text)" }}>Delete schedule?</p>
                  <p className="text-[12px] mt-0.5" style={{ color: "var(--color-text3)" }}>{deleteTarget.name}</p>
                </div>
              </div>
              <button onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg hover:bg-bg3 transition-colors"
                style={{ color: "var(--color-text3)", border: "none", background: "transparent", cursor: "pointer" }}>
                <IconX size={16} />
              </button>
            </div>

            {/* Warning */}
            {deleteTarget.action === "start_outreach" && (
              <div className="rounded-xl px-4 py-3 text-[12px] leading-relaxed"
                style={{ background: "rgba(245,166,35,0.08)", border: "1px solid rgba(245,166,35,0.2)", color: "#b45309" }}>
                This schedule may have already moved leads to <strong>In Outreach</strong>. Would you also like to reset those leads back to <strong>New</strong> so they can be re-contacted?
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-col gap-2">
              {deleteTarget.action === "start_outreach" && (
                <button
                  onClick={() => deleteJob(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[13px] font-semibold transition-all hover:brightness-105"
                  style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)", color: "#fff", border: "none", cursor: "pointer" }}
                >
                  Delete & reset leads to New
                </button>
              )}
              <button
                onClick={() => deleteJob(false)}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[13px] font-semibold transition-all"
                style={{ background: "rgba(255,107,107,0.1)", color: "#ff6b6b", border: "1px solid rgba(255,107,107,0.2)", cursor: "pointer" }}
              >
                Delete schedule only
              </button>
              <button
                onClick={() => setDeleteTarget(null)}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-[13px] font-semibold transition-all hover:bg-bg3"
                style={{ background: "transparent", color: "var(--color-text3)", border: "1px solid var(--color-bg4)", cursor: "pointer" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
