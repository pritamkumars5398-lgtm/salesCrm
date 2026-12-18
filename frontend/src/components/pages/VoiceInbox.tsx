"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconSearch, IconPhone, IconPhoneCall, IconPlayerStop, IconX, IconFilter } from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import type { Lead, CallStatus } from "@/store/types";
import Avatar from "@/components/ui/Avatar";
import CallConvo, { CALL_STATUS_META, ACTIVE_CALL_STATUSES, fmtDuration, displayCallStatus } from "@/components/drawer/CallConvo";
import { formatTimestamp } from "@/components/inbox/InboxLeadList";
import GroupFilterSelect from "@/components/leads/GroupFilterSelect";
import CallStopAlert from "@/components/calls/CallStopAlert";
import LeadDetailPanel from "@/components/ui/LeadDetailPanel";
import { friendlyError } from "@/lib/friendly-error";

const ACCENT = "#f5a623";

interface LastCall {
  _id: string;
  status: CallStatus;
  createdAt: string;
  answeredAt?: string;
  durationSec?: number;
  summary?: string;
  sentiment?: "positive" | "neutral" | "negative";
  outcome?: string;
  error?: string;
}

interface CalledRow {
  lead: Lead;
  lastCall: LastCall;
  total: number;
  answered: number;
  talkSec: number;
}

interface Stats {
  calls: number;
  answered: number;
  live: number;
  talkSec: number;
  interested: number;
  callback: number;
  notInterested: number;
  todayCalls: number;
  todayAnswered: number;
  todayTalkSec: number;
  todayInterested: number;
  todayCallback: number;
  yesterdayCalls: number;
}

const EMPTY_STATS: Stats = {
  calls: 0, answered: 0, live: 0, talkSec: 0,
  interested: 0, callback: 0, notInterested: 0,
  todayCalls: 0, todayAnswered: 0, todayTalkSec: 0, todayInterested: 0, todayCallback: 0, yesterdayCalls: 0,
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "uncalled", label: "Not called" },
  { id: "live", label: "Live" },
  { id: "answered", label: "Answered" },
  { id: "missed", label: "Not answered" },
  { id: "failed", label: "Failed" },
  { id: "saved", label: "★ Saved" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

const DATE_PRESETS = [
  { id: "", label: "All time" },
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "last30", label: "Last 30 days" },
] as const;
type DatePreset = (typeof DATE_PRESETS)[number]["id"];

/** Returns [from, to] ISO strings for a preset in Asia/Kolkata. */
function presetRange(preset: DatePreset): [string, string] | [] {
  const tz = "Asia/Kolkata";
  const now = new Date();
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now); // "YYYY-MM-DD"
  const startOfDay = (d: string) => new Date(`${d}T00:00:00+05:30`).toISOString();
  const endOfDay = (d: string) => new Date(`${d}T23:59:59.999+05:30`).toISOString();
  if (preset === "today") return [startOfDay(todayStr), endOfDay(todayStr)];
  if (preset === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const ys = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(y);
    return [startOfDay(ys), endOfDay(ys)];
  }
  if (preset === "last7") { const d = new Date(now); d.setDate(d.getDate() - 6); return [startOfDay(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d)), endOfDay(todayStr)]; }
  if (preset === "last30") { const d = new Date(now); d.setDate(d.getDate() - 29); return [startOfDay(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d)), endOfDay(todayStr)]; }
  return [];
}

function fmtTalkTime(sec: number) {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/** Infra / AI-agent failures that will break every following dial in a batch. */
const INFRA_CALL_ERROR_RE =
  /elevenlabs|session failed|gemini|api key|agent.*(unavail|not available)|not available|did not respond|plivo connection error|unable to connect|bridge|override for field|isn't set up|aren't ready|voice.*not|insufficient (balance|funds)|plivo.*(balance|cash)/i;

function isInfraCallError(error?: string | null): boolean {
  return !!(error && INFRA_CALL_ERROR_RE.test(error));
}

function callPreview(c: LastCall, isAdmin = false): string {
  const status = displayCallStatus(c);
  if (status === "completed") {
    const bits = [fmtDuration(c.durationSec), c.outcome?.replace(/_/g, " "), c.summary].filter(Boolean);
    return bits.join(" · ");
  }
  if (c.error && status === "failed") {
    return friendlyError(c.error, { isAdmin }).title;
  }
  return CALL_STATUS_META[status]?.label ?? status;
}

export default function VoiceInbox() {
  const { activeAgent, showToast, leads, isSuperadmin } = useAppStore();
  const agentId = activeAgent?._id;
  const [detailLeadOpen, setDetailLeadOpen] = useState(false);

  const [rows, setRows] = useState<CalledRow[]>([]);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterId>("all");
  // Narrow by how the latest call went. Uncalled leads have no call, so they hide while these are set.
  const [outcome, setOutcome] = useState("");
  const [sentiment, setSentiment] = useState("");
  const outcomeRef = useRef(outcome);
  outcomeRef.current = outcome;
  const sentimentRef = useRef(sentiment);
  sentimentRef.current = sentiment;
  const callFilterOn = !!(outcome || sentiment);
  const [groupId, setGroupId] = useState("");
  const groupRef = useRef(groupId);
  groupRef.current = groupId;
  const [datePreset, setDatePreset] = useState<DatePreset>("");
  const datePresetRef = useRef(datePreset);
  datePresetRef.current = datePreset;
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Leads with a phone number that haven't been called yet (paged, like the WhatsApp inbox)
  const [others, setOthers] = useState<Lead[]>([]);
  const [othersPage, setOthersPage] = useState(1);
  const [othersHasMore, setOthersHasMore] = useState(true);
  const [othersLoading, setOthersLoading] = useState(false);

  const selectedSig = useRef("");

  // Pick several leads and let the AI call them one after another.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [run, setRun] = useState<{ total: number; done: number; failed: number; current: string; max: number; stopReason?: string } | null>(null);
  /** Shown after a batch stops for ElevenLabs / bridge / setup errors. */
  const [runStopReason, setRunStopReason] = useState<string | null>(null);
  const [runStopCounts, setRunStopCounts] = useState<{ done: number; total: number } | null>(null);
  const stopRun = useRef(false);

  function togglePick(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function callSlots(): Promise<{ live: number; max: number }> {
    try {
      const res = await crmFetch(`/api/voice/calls?agentId=${agentId}&status=live`);
      const data = await res.json();
      return { live: data?.slots?.live ?? data?.stats?.live ?? 0, max: Math.max(1, data?.slots?.max ?? 1) };
    } catch {
      return { live: 0, max: 1 };
    }
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /**
   * Call the picked leads several at a time: dial as long as a line is free (up to the
   * workspace's "calls at once" limit), and dial the next lead as soon as a call ends.
   * ElevenLabs / bridge / setup failures stop the whole run, hang up live lines, and show why.
   */
  async function callPicked() {
    if (!agentId || run) return;
    const leadById = new Map([...rows.map((r) => r.lead), ...others].map((l) => [l._id, l]));
    const ids = [...picked].filter((id) => leadById.has(id));
    if (!ids.length) return;
    stopRun.current = false;
    setRunStopReason(null);
    let done = 0;
    let failed = 0;
    let stopReason = "";
    const runStartedAt = Date.now();
    const first = await callSlots();
    setRun({ total: ids.length, done, failed, current: "", max: first.max });

    function stopForReason(reason: string) {
      stopReason = reason;
      stopRun.current = true;
      setRunStopReason(reason);
      setRunStopCounts({ done, total: ids.length });
      setRun((r) => (r ? { ...r, stopReason: reason } : r));
    }

    /** Any recent failed call (this batch window) with an infra/AI error. */
    async function findRecentInfraError(preferLeadId?: string): Promise<string | null> {
      try {
        const res = await crmFetch(`/api/voice/calls?agentId=${agentId}`);
        if (!res.ok) return null;
        const data = await res.json();
        const list = (data.rows as CalledRow[]) || [];
        if (preferLeadId) {
          const row = list.find((r) => r.lead._id === preferLeadId);
          if (isInfraCallError(row?.lastCall?.error)) return row!.lastCall.error!;
        }
        for (const row of list) {
          const c = row.lastCall;
          if (!c?.error || !isInfraCallError(c.error)) continue;
          const at = new Date(c.createdAt).getTime();
          if (at >= runStartedAt - 5000) return c.error;
        }
      } catch { /* ignore */ }
      return null;
    }

    /**
     * After dialing: watch ~12s for a fast ElevenLabs/bridge fail (or the call ending).
     * Longer-lived infra fails are caught again before the next dial / while waiting for a free line.
     */
    async function waitAfterPlace(leadId: string): Promise<string | null> {
      for (let i = 0; i < 6 && !stopRun.current; i++) {
        await sleep(2000);
        const infra = await findRecentInfraError(leadId);
        if (infra) return infra;
        try {
          const res = await crmFetch(`/api/voice/calls?agentId=${agentId}`);
          if (!res.ok) continue;
          const data = await res.json();
          const row = ((data.rows as CalledRow[]) || []).find((r) => r.lead._id === leadId);
          const status = row?.lastCall ? displayCallStatus(row.lastCall) : "";
          if (status && !ACTIVE_CALL_STATUSES.includes(status)) return null;
        } catch { /* keep polling */ }
      }
      return findRecentInfraError(leadId);
    }

    /** Hang up every live/connecting call so the batch really stops. */
    async function hangupLiveCalls() {
      try {
        const res = await crmFetch(`/api/voice/calls?agentId=${agentId}&status=live`);
        if (!res.ok) return;
        const data = await res.json();
        const liveRows = (data.rows as CalledRow[]) || [];
        await Promise.all(
          liveRows.map((r) => {
            const callId = r.lastCall?._id;
            if (!callId) return Promise.resolve();
            return crmFetch(`/api/voice/hangup?callId=${callId}`, { method: "POST" }).catch(() => null);
          }),
        );
      } catch { /* ignore */ }
    }

    for (const id of ids) {
      if (stopRun.current) break;
      const lead = leadById.get(id)!;
      // wait for a free line (all lines busy = wait for one call to end; ~15 min at most)
      let placed = false;
      for (let t = 0; t < 225 && !stopRun.current && !placed; t++) {
        // Another concurrent line may have already failed with ElevenLabs - stop before dialing more.
        const priorInfra = await findRecentInfraError();
        if (priorInfra) {
          stopForReason(priorInfra);
          await hangupLiveCalls();
          break;
        }
        const slots = await callSlots();
        setRun({ total: ids.length, done, failed, current: lead.fullName, max: slots.max, stopReason: stopReason || undefined });
        if (slots.live >= slots.max) { await sleep(4000); continue; }
        const res = await crmFetch(`/api/leads/${id}/call`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }).catch(() => null);
        if (res?.status === 429) { await sleep(4000); continue; } // a line was taken meanwhile - wait
        placed = true;
        if (!res?.ok) {
          failed++;
          const data = res ? await res.json().catch(() => ({})) : {};
          const err = (data.error as string) || "Couldn't reach the server.";
          // Setup problems, plan limits, or ElevenLabs errors → stop the whole run.
          if (!res || res.status === 403 || res.status === 503 || /limit|not set up|isn't set up|configured|aren't ready|elevenlabs|not available|session failed|bridge/i.test(err)) {
            stopForReason(err);
            await hangupLiveCalls();
          }
        } else {
          done++;
          setPicked((p) => { const n = new Set(p); n.delete(id); return n; });
          setOthers((prev) => prev.filter((l) => l._id !== id)); // called now: off the "Not called" list
          loadCalls(false);
          // Poll until connect settles or ElevenLabs/bridge fails - don't keep dialing blindly.
          const infraErr = await waitAfterPlace(id);
          loadCalls(false);
          if (infraErr) {
            failed++;
            done = Math.max(0, done - 1);
            stopForReason(infraErr);
            await hangupLiveCalls();
          }
        }
      }
      if (!placed && !stopRun.current) { failed++; }
      setRun((r) => (r ? { ...r, done, failed, stopReason: stopReason || undefined } : r));
    }
    if (stopReason) await hangupLiveCalls();
    setRun(null);
    loadCalls(false);
    if (!stopReason) {
      showToast(`${done} call${done === 1 ? "" : "s"} placed${failed ? `, ${failed} failed` : ""}`, failed && !done ? "error" : "success");
    }
  }
  const othersReq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  // Long-running work (the "Call selected" queue, polling) calls loadCalls from old renders,
  // so it reads the filter and search from refs - always what's on screen now - and only the
  // newest request may update the list (an older, slower answer can't blank it).
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const searchRef = useRef(debouncedSearch);
  searchRef.current = debouncedSearch;
  const callsReq = useRef(0);

  async function loadCalls(showSpinner = false) {
    if (!agentId) return;
    const reqId = ++callsReq.current;
    const currentFilter = filterRef.current;
    if (currentFilter === "uncalled") {
      setRows([]);
      setLoading(false);
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const qs = new URLSearchParams({ agentId, status: currentFilter });
      if (searchRef.current) qs.set("q", searchRef.current);
      if (outcomeRef.current) qs.set("outcome", outcomeRef.current);
      if (sentimentRef.current) qs.set("sentiment", sentimentRef.current);
      if (groupRef.current) qs.set("groupId", groupRef.current);
      const [dFrom, dTo] = presetRange(datePresetRef.current);
      if (dFrom) qs.set("dateFrom", dFrom);
      if (dTo) qs.set("dateTo", dTo);
      const res = await crmFetch(`/api/voice/calls?${qs}`);
      if (!res.ok) return;
      const data = await res.json();
      if (reqId !== callsReq.current) return; // a newer refresh already ran
      setRows(data.rows ?? []);
      setStats(data.stats ?? EMPTY_STATS);
    } catch {
      // next poll retries
    } finally {
      if (showSpinner && reqId === callsReq.current) setLoading(false);
    }
  }

  async function loadOthers(page: number) {
    // Page 1 (new search/filter) always runs; extra pages wait for the current one.
    if (!agentId || (page > 1 && othersLoading)) return;
    const reqId = ++othersReq.current;
    setOthersLoading(true);
    try {
      const q = (debouncedSearch ? `&q=${encodeURIComponent(debouncedSearch)}` : "") + (groupId ? `&groupId=${groupId}` : "");
      // The server leaves out every lead that was ever called, so "Not called" stays right
      // whichever filter is on (the call rows aren't loaded for the "Not called" filter).
      const res = await crmFetch(`/api/leads?agentId=${agentId}&page=${page}&limit=25&requireContact=phone&notCalled=1${q}`);
      const data = await res.json();
      if (reqId !== othersReq.current) return; // a newer search superseded this one
      const fresh: Lead[] = data.leads ?? [];
      setOthersHasMore(page < (data.totalPages ?? 1));
      setOthers((prev) => {
        if (page === 1) return fresh;
        const seen = new Set(prev.map((l) => l._id));
        return [...prev, ...fresh.filter((l) => !seen.has(l._id))];
      });
      setOthersPage(page);
    } catch {
      // ignore - user can scroll again
    } finally {
      if (reqId === othersReq.current) setOthersLoading(false);
    }
  }

  useEffect(() => {
    loadCalls(true);
    if ((filter === "all" || filter === "uncalled") && !callFilterOn) loadOthers(1);
    else setOthers([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, filter, debouncedSearch, outcome, sentiment, groupId, datePreset]);

  // Poll faster while any call is live so statuses and transcripts stay current.
  useEffect(() => {
    const id = setInterval(() => loadCalls(false), stats.live > 0 ? 4000 : 15000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId, filter, debouncedSearch, stats.live, outcome, sentiment, groupId, datePreset]);

  // When the selected lead's latest call changes (ended, summary arrived…), refresh its history panel.
  useEffect(() => {
    if (!selectedLead) return;
    const row = rows.find((r) => r.lead._id === selectedLead._id);
    const sig = row ? `${row.lastCall._id}:${row.lastCall.status}:${row.lastCall.summary ?? ""}:${row.total}` : "";
    if (sig !== selectedSig.current) {
      selectedSig.current = sig;
      setRefreshKey((k) => k + 1);
    }
  }, [rows, selectedLead]);

  const calledIds = useMemo(() => new Set(rows.map((r) => r.lead._id)), [rows]);
  const uncalled = useMemo(() => others.filter((l) => !calledIds.has(l._id)), [others, calledIds]);

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
    if ((filter === "all" || filter === "uncalled") && othersHasMore && !othersLoading && scrollHeight - scrollTop - clientHeight < 80) {
      loadOthers(othersPage + 1);
    }
  }

  const checkbox = (id: string) => (
    <input
      type="checkbox"
      checked={picked.has(id)}
      disabled={!!run}
      onClick={(e) => e.stopPropagation()}
      onChange={() => togglePick(id)}
      className="mt-2 flex-shrink-0 cursor-pointer"
      style={{ accentColor: ACCENT }}
      aria-label="Select to call"
    />
  );

  if (!activeAgent) return null;

  const todayCalls = stats.todayCalls ?? 0;
  const todayAnswered = stats.todayAnswered ?? 0;
  const todayTalkSec = stats.todayTalkSec ?? 0;
  const todayInterested = stats.todayInterested ?? 0;
  const todayCallback = stats.todayCallback ?? 0;
  const todayAnswerRate = todayCalls ? Math.round((todayAnswered / todayCalls) * 100) : 0;

  type TodayChip = "calls" | "answered" | "talk" | "interested" | "callback" | "live";
  function openTodayDetails(chip: TodayChip) {
    setSentiment("");
    setGroupId("");
    setFiltersOpen(false);
    if (chip === "live") {
      setDatePreset("");
      setOutcome("");
      setFilter("live");
      return;
    }
    setDatePreset("today");
    if (chip === "calls") {
      setOutcome("");
      setFilter("all");
    } else if (chip === "answered" || chip === "talk") {
      setOutcome("");
      setFilter("answered");
    } else if (chip === "interested") {
      setOutcome("interested");
      setFilter("answered");
    } else if (chip === "callback") {
      setOutcome("callback");
      setFilter("answered");
    }
  }
  const chipActive = (chip: TodayChip) => {
    if (chip === "live") return filter === "live" && !datePreset && !outcome;
    if (chip === "calls") return datePreset === "today" && filter === "all" && !outcome;
    if (chip === "answered" || chip === "talk") return datePreset === "today" && filter === "answered" && !outcome;
    if (chip === "interested") return datePreset === "today" && outcome === "interested";
    if (chip === "callback") return datePreset === "today" && outcome === "callback";
    return false;
  };

  return (
    <div className="flex flex-col h-full" style={{ background: "var(--color-bg2)" }}>
      {/* Header: today's stats + filters */}
      <div
        className="flex items-center gap-2 px-4 border-b flex-shrink-0 overflow-x-auto"
        style={{ borderColor: "var(--color-bg4)", height: 52 }}
        onWheel={(e) => {
          if (e.deltaY !== 0 && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) {
            e.currentTarget.scrollLeft += e.deltaY;
          }
        }}
      >
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold px-3 rounded-[9px] flex-shrink-0" style={{ height: 34, background: `${ACCENT}1f`, color: ACCENT }}>
          <IconPhone size={15} /> Voice calls
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wide flex-shrink-0" style={{ color: ACCENT }}>
          Today
        </span>
        {([
          { id: "calls" as const, label: "Calls", val: String(todayCalls) },
          { id: "answered" as const, label: "Answered", val: `${todayAnswered}${todayCalls ? ` (${todayAnswerRate}%)` : ""}` },
          { id: "talk" as const, label: "Talk time", val: fmtTalkTime(todayTalkSec) },
          { id: "interested" as const, label: "Interested", val: String(todayInterested) },
          { id: "callback" as const, label: "Callback", val: String(todayCallback) },
        ]).map(({ id, label, val }) => {
          const on = chipActive(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => openTodayDetails(id)}
              title={`Show today's ${label.toLowerCase()}`}
              className="text-[11.5px] px-2.5 py-1 rounded-md flex-shrink-0 border-none cursor-pointer"
              style={{
                background: on ? `${ACCENT}1f` : "var(--color-bg3)",
                color: on ? ACCENT : "var(--color-text3)",
              }}
            >
              {label} <b style={{ color: on ? ACCENT : "var(--color-text)" }}>{val}</b>
            </button>
          );
        })}
        {stats.live > 0 && (
          <button
            type="button"
            onClick={() => openTodayDetails("live")}
            title="Show live calls"
            className="flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-md flex-shrink-0 border-none cursor-pointer"
            style={{
              background: chipActive("live") ? "rgba(34,201,122,0.22)" : "rgba(34,201,122,0.14)",
              color: "#22c97a",
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: "#22c97a" }} />
            {stats.live} live
          </button>
        )}
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Lead list */}
        <div className="flex flex-col h-full flex-shrink-0" style={{ width: 300, borderRight: "1px solid var(--color-bg4)", background: "var(--color-bg2)" }}>
          <div className="px-3 pt-3 pb-2 flex flex-col gap-2 flex-shrink-0" style={{ borderBottom: "1px solid color-mix(in srgb, var(--color-bg4) 55%, transparent)" }}>
            {/* Search + Filters on one easy row */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <IconSearch size={13} className="absolute top-1/2 -translate-y-1/2 left-2.5" style={{ color: "var(--color-text3)" }} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search leads..."
                  className="w-full text-[12px] rounded-lg pl-7 pr-2.5 py-1.5 outline-none border-none"
                  style={{ background: "var(--color-bg3)", color: "var(--color-text)" }}
                />
              </div>
              <div className="relative flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium border-none cursor-pointer"
                  style={{
                    height: 30,
                    background: filtersOpen || callFilterOn || groupId || datePreset ? `${ACCENT}1f` : "var(--color-bg3)",
                    color: filtersOpen || callFilterOn || groupId || datePreset ? ACCENT : "var(--color-text2)",
                  }}
                  title="More filters"
                >
                  <IconFilter size={13} />
                  Filters
                  {(callFilterOn || !!groupId || !!datePreset) && (
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: ACCENT }} />
                  )}
                </button>
                {filtersOpen && (
                  <div
                    className="absolute right-0 top-[calc(100%+6px)] z-50 flex w-[220px] flex-col gap-2 rounded-xl p-2.5 shadow-lg"
                    style={{
                      background: "var(--color-bg2)",
                      border: "1px solid color-mix(in srgb, var(--color-bg4) 70%, transparent)",
                    }}
                  >
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-semibold" style={{ color: "var(--color-text3)" }}>Time</label>
                      <select
                        value={datePreset}
                        onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                        className="form-input form-input--compact w-full"
                      >
                        {DATE_PRESETS.map(({ id, label }) => (
                          <option key={id} value={id}>{label}</option>
                        ))}
                      </select>
                    </div>
                    {agentId && (
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-semibold" style={{ color: "var(--color-text3)" }}>Group</label>
                        <GroupFilterSelect agentId={agentId} value={groupId} onChange={setGroupId} accent={ACCENT} className="w-full" />
                      </div>
                    )}
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-semibold" style={{ color: "var(--color-text3)" }}>Outcome</label>
                      <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="form-input form-input--compact w-full">
                        <option value="">Any outcome</option>
                        <option value="interested">Interested</option>
                        <option value="callback">Call back later</option>
                        <option value="not_interested">Not interested</option>
                        <option value="no_decision">No decision</option>
                        <option value="wrong_number">Wrong number</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] font-semibold" style={{ color: "var(--color-text3)" }}>Mood</label>
                      <select value={sentiment} onChange={(e) => setSentiment(e.target.value)} className="form-input form-input--compact w-full">
                        <option value="">Any mood</option>
                        <option value="positive">Positive</option>
                        <option value="neutral">Neutral</option>
                        <option value="negative">Negative</option>
                      </select>
                    </div>
                    {(callFilterOn || !!groupId || !!datePreset) && (
                      <button
                        type="button"
                        onClick={() => { setOutcome(""); setSentiment(""); setGroupId(""); setDatePreset(""); }}
                        className="text-[11px] font-medium rounded-lg py-1.5 border-none cursor-pointer"
                        style={{ background: "var(--color-bg3)", color: "var(--color-text3)" }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Status pills */}
            <div className="flex flex-wrap gap-1">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className="text-[11px] font-medium px-2.5 py-1 rounded-full border-none cursor-pointer flex-shrink-0"
                  style={{
                    background: filter === id ? `${ACCENT}1f` : "transparent",
                    color: filter === id ? ACCENT : "var(--color-text3)",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto" onScroll={handleScroll}>
            {loading ? (
              <div className="flex items-center justify-center py-10 text-[12px]" style={{ color: "var(--color-text3)" }}>Loading…</div>
            ) : (
              <>
                {rows.length === 0 && ((filter !== "all" && filter !== "uncalled") || callFilterOn || uncalled.length === 0) && (
                  <div className="flex flex-col items-center justify-center py-14 px-4 text-center gap-1">
                    <p className="text-[12.5px] font-medium" style={{ color: "var(--color-text2)" }}>
                      {(filter === "all" || filter === "uncalled") && !callFilterOn ? "No uncalled leads found" : "No calls match this filter"}
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--color-text3)" }}>
                      {search ? "Try a different search." : "Calls you place to leads show up here."}
                    </p>
                  </div>
                )}

                {rows.map(({ lead, lastCall, total }) => {
                  const isSelected = selectedLead?._id === lead._id;
                  const status = displayCallStatus(lastCall);
                  const meta = CALL_STATUS_META[status] ?? CALL_STATUS_META.failed;
                  const live = ACTIVE_CALL_STATUSES.includes(status);
                  return (
                    <div
                      role="button"
                      tabIndex={0}
                      key={lead._id}
                      onClick={() => setSelectedLead(lead)}
                      className="flex items-start gap-2.5 w-full text-left px-4 py-3 border-none cursor-pointer transition-colors"
                      style={{ background: isSelected ? "var(--color-bg3)" : picked.has(lead._id) ? `${ACCENT}0f` : "transparent", borderBottom: "1px solid var(--color-bg4)" }}
                    >
                      {checkbox(lead._id)}
                      <Avatar name={lead.fullName} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-semibold truncate" style={{ color: isSelected ? ACCENT : "var(--color-text)" }}>
                            {lead.fullName}
                          </span>
                          <span className="text-[10px] flex-shrink-0" style={{ color: "var(--color-text3)" }}>
                            {formatTimestamp(lastCall.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-start gap-1.5 mt-0.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 rounded-full text-[9.5px] font-semibold uppercase tracking-wide flex-shrink-0 ${live ? "animate-pulse" : ""}`}
                            style={{ background: meta.bg, color: meta.color }}
                          >
                            {meta.label}
                          </span>
                          <span
                            className={`text-[11px] min-w-0 ${status === "failed" && lastCall.error ? "whitespace-normal break-words" : "truncate"}`}
                            style={{ color: status === "failed" && lastCall.error ? "#ff6b6b" : "var(--color-text3)" }}
                            title={callPreview(lastCall, !!isSuperadmin)}
                          >
                            {callPreview(lastCall, !!isSuperadmin)}
                          </span>
                        </div>
                        {total > 1 && (
                          <div className="text-[10px] mt-0.5" style={{ color: "var(--color-text4)" }}>{total} calls</div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {(filter === "all" || filter === "uncalled") && uncalled.length > 0 && (
                  <>
                    <div className="px-3 pt-3 pb-1.5 text-[10px] font-semibold tracking-widest uppercase flex items-center justify-between" style={{ color: "var(--color-text3)" }}>
                      <span>Not called yet</span>
                      <span className="flex items-center gap-2">
                        <span className="text-[9.5px] font-normal lowercase">{uncalled.length} leads</span>
                        <button
                          type="button"
                          disabled={!!run}
                          onClick={() => {
                            const allPicked = uncalled.every((l) => picked.has(l._id));
                            setPicked((p) => {
                              const n = new Set(p);
                              uncalled.forEach((l) => (allPicked ? n.delete(l._id) : n.add(l._id)));
                              return n;
                            });
                          }}
                          className="text-[10px] font-semibold normal-case tracking-normal border-none bg-transparent cursor-pointer p-0"
                          style={{ color: ACCENT }}
                        >
                          {uncalled.every((l) => picked.has(l._id)) ? "Clear" : "Select all"}
                        </button>
                      </span>
                    </div>
                    {uncalled.map((lead) => {
                      const isSelected = selectedLead?._id === lead._id;
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          key={lead._id}
                          onClick={() => setSelectedLead(lead)}
                          className="flex items-start gap-2.5 w-full text-left px-4 py-3 border-none cursor-pointer transition-colors"
                          style={{ background: isSelected ? "var(--color-bg3)" : picked.has(lead._id) ? `${ACCENT}0f` : "transparent", borderBottom: "1px solid var(--color-bg4)" }}
                        >
                          {checkbox(lead._id)}
                          <Avatar name={lead.fullName} size="sm" />
                          <div className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-semibold truncate" style={{ color: isSelected ? ACCENT : "var(--color-text)" }}>
                              {lead.fullName}
                            </span>
                            <span className="block text-[11px] truncate mt-0.5" style={{ color: "var(--color-text3)" }}>
                              {[lead.jobTitle, lead.location, lead.phone].filter(Boolean).join(" · ")}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
                {othersLoading && (
                  <div className="flex items-center justify-center py-4 text-[11px]" style={{ color: "var(--color-text3)" }}>Loading more…</div>
                )}
              </>
            )}
          </div>

          {/* Call the picked leads one after another */}
          {runStopReason && !run && (
            <CallStopAlert
              reason={runStopReason}
              done={runStopCounts?.done}
              total={runStopCounts?.total}
              onClose={() => { setRunStopReason(null); setRunStopCounts(null); }}
            />
          )}
          {(picked.size > 0 || run) && (
            <div className="flex-shrink-0 border-t p-3 flex flex-col gap-2" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)" }}>
              {run ? (
                <>
                  <div className="flex items-center justify-between text-[12px]">
                    <span style={{ color: "var(--color-text2)" }}>
                      Calling <b style={{ color: "var(--color-text)" }}>{Math.min(run.done + run.failed + 1, run.total)} of {run.total}</b>
                      {run.current && <span style={{ color: "var(--color-text3)" }}> · {run.current}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => { stopRun.current = true; }}
                      className="flex items-center gap-1 text-[11.5px] font-semibold px-2 py-1 rounded-md border-none cursor-pointer"
                      style={{ background: "rgba(239,68,68,0.12)", color: "#ef4444" }}
                    >
                      <IconPlayerStop size={12} /> Stop
                    </button>
                  </div>
                  {run.stopReason && (
                    <p className="text-[11px] leading-snug m-0 break-words" style={{ color: "#ff6b6b" }}>
                      Stopping: {run.stopReason}
                    </p>
                  )}
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-bg4)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${((run.done + run.failed) / run.total) * 100}%`, background: ACCENT }} />
                  </div>
                  <span className="text-[10.5px]" style={{ color: "var(--color-text3)" }}>{run.max > 1 ? `Up to ${run.max} calls at once - the next lead is dialled as soon as a line frees up.` : "One call at a time - your admin set the limit to 1 call at once."}</span>
                </>
              ) : picked.size > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-[12px] flex-1" style={{ color: "var(--color-text2)" }}><b>{picked.size}</b> selected</span>
                  <button type="button" onClick={() => setPicked(new Set())} title="Clear selection" className="flex p-1.5 rounded-md border-none cursor-pointer" style={{ background: "var(--color-bg3)", color: "var(--color-text3)" }}>
                    <IconX size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={callPicked}
                    className="flex items-center gap-1.5 text-[12.5px] font-bold px-3 py-1.5 rounded-lg border-none cursor-pointer text-white"
                    style={{ background: ACCENT }}
                  >
                    <IconPhoneCall size={14} /> Call selected
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>

        {/* Selected lead's calls */}
        <div className="flex-1 min-w-0">
          {selectedLead ? (
            <CallConvo
              key={selectedLead._id}
              lead={leads.find((l) => l._id === selectedLead._id) ?? selectedLead}
              refreshKey={refreshKey}
              onOpenLeadDetails={() => setDetailLeadOpen(true)}
              onCallStarted={() => {
                // it's been called now: take it off "Not called" right away
                const id = selectedLead._id;
                setOthers((prev) => prev.filter((l) => l._id !== id));
                loadCalls(false);
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center px-6">
              <span className="flex items-center justify-center mb-3" style={{ width: 56, height: 56, borderRadius: 16, background: `${ACCENT}14` }}>
                <IconPhoneCall size={24} style={{ color: ACCENT }} />
              </span>
              <p className="text-[13px] font-medium" style={{ color: "var(--color-text2)" }}>Select a lead</p>
              <p className="text-[11.5px] mt-1 max-w-[280px]" style={{ color: "var(--color-text3)" }}>
                See every call with recordings, transcripts and AI summaries - or place a new AI call.
              </p>
            </div>
          )}
        </div>
      </div>
      {detailLeadOpen && selectedLead && (
        <LeadDetailPanel
          lead={leads.find((l) => l._id === selectedLead._id) ?? selectedLead}
          hideCallButtons
          onClose={() => setDetailLeadOpen(false)}
        />
      )}
    </div>
  );
}
