"use client";
import { sourceLabel } from "@/lib/utils/lead-source";
import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  IconSearch, IconPlus, IconRefresh, IconMessageCircle,
  IconPlayerPlay, IconCheck, IconX, IconEye, IconCalendarCheck,
  IconExternalLink, IconAlertCircle, IconTrash, IconRestore, IconTrashX,
  IconUsers, IconMailOff, IconPhoneOff, IconMapPin, IconColumns3,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import type { Lead, Channel } from "@/store/types";
import StatusPill from "@/components/ui/Pill";
import Avatar from "@/components/ui/Avatar";
import LeadDetailPanel from "@/components/ui/LeadDetailPanel";
import EmptyState from "@/components/ui/EmptyState";
import { SkeletonTableRow } from "@/components/ui/Skeleton";
import { STATUS_TABS, SOURCE_META } from "@/lib/constants/leads";
import { CHANNEL_CONFIG } from "@/lib/constants/channels";
import { startLeadOutreach, mapWithConcurrency, deleteLeads, restoreLeads, permanentlyDeleteLeads } from "@/lib/api/leads.api";
import { startManualRun } from "@/lib/api/campaigns.api";
import { listLeadGroups } from "@/lib/api/workspace.api";
import LeadGroupBar from "@/components/leads/LeadGroupBar";
import BulkGroupActions from "@/components/leads/BulkGroupActions";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, crmFetch } from "@/lib/api/client";

const CHANNEL_ICONS: Record<string, { Icon: React.ElementType; cls: string }> = {
  email: { Icon: CHANNEL_CONFIG.email.Icon, cls: "text-[#4dabf7] bg-[rgba(77,171,247,0.1)]" },
  whatsapp: { Icon: CHANNEL_CONFIG.whatsapp.Icon, cls: "text-[#22c97a] bg-[rgba(34,201,122,0.1)]" },
  sms: { Icon: CHANNEL_CONFIG.sms.Icon, cls: "text-[#cc99ff] bg-[rgba(204,153,255,0.1)]" },
  call: { Icon: CHANNEL_CONFIG.call.Icon, cls: "text-[#f5a623] bg-[rgba(245,166,35,0.1)]" },
};

function SourceBadge({ source, llmProvider }: { source: string, llmProvider?: string }) {
  const meta = SOURCE_META[source] ?? { label: source, color: "var(--color-text3)", bg: "var(--color-bg3)", dot: "var(--color-text3)" };
  
  // Never show which AI or scraper found the lead — just where it came from.
  void llmProvider;
  const label = source === "LLM" || source === "Apify" ? sourceLabel(source) : meta.label;

  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      fontSize: 11, fontWeight: 600,
      padding: "3px 8px", borderRadius: 99,
      background: meta.bg, color: meta.color,
      border: `1px solid ${meta.color}22`,
      whiteSpace: "nowrap",
    }}>
      <span style={{ width: 5, height: 5, borderRadius: "50%", background: meta.dot, flexShrink: 0 }} />
      {label}
    </span>
  );
}

interface LeadsResponse {
  leads: Lead[];
  total: number;
  page: number;
  totalPages: number;
  statusCounts?: Record<string, number>;
  dateOptions?: { value: string; count: number }[];
  remainingEligible?: number;
  jobTitles?: string[];
}

interface Props { onAddLead: () => void; }

const HIDDEN_COLS_KEY = "leads.hiddenColumns";
/** Columns the user can hide (Name always shows). */
const OPTIONAL_COLUMNS = ["Company", "Location", "Source", "Channels", "Status", "Added", "Action"];

export default function Leads({ onAddLead }: Props) {
  const { activeAgent, leads, setLeads, updateLead, removeLeads, openDrawer, showToast, updateAgentLeadCount, activeCampaign, setActiveCampaign, setCampaignPanelOpen, syncing, askConfirm } = useAppStore();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [missingContact, setMissingContact] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailLead, setDetailLead] = useState<Lead | null>(null);
  const [locationFilter, setLocationFilter] = useState("all");
  const [locations, setLocations] = useState<{ name: string; active: boolean }[]>([]);
  const [addedDateFilter, setAddedDateFilter] = useState("all");
  const [outreachFilter, setOutreachFilter] = useState("all");
  const [dateOptions, setDateOptions] = useState<{ value: string; label: string; count: number }[]>([]);
  const [runOpen, setRunOpen] = useState(false);
  const [runCount, setRunCount] = useState(15);
  const [starting, setStarting] = useState(false);
  const [sequence, setSequence] = useState<any>(null);
  const [trashView, setTrashView] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [remainingEligible, setRemainingEligible] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Which optional columns are hidden — remembered per browser.
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  // Read after mount: the server render has no localStorage, and both renders must match.
  useEffect(() => {
    try { setHiddenCols(new Set(JSON.parse(localStorage.getItem(HIDDEN_COLS_KEY) || "[]"))); } catch { /* private mode */ }
  }, []);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const show = (col: string) => !hiddenCols.has(col);
  function toggleColumn(col: string) {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col); else next.add(col);
      try { localStorage.setItem(HIDDEN_COLS_KEY, JSON.stringify([...next])); } catch { /* private mode */ }
      return next;
    });
  }
  const [actionsOpen, setActionsOpen] = useState(false);
  const [jobTitleFilter, setJobTitleFilter] = useState("all");
  const [jobTitles, setJobTitles] = useState<string[]>([]);
  const [websiteFilter, setWebsiteFilter] = useState("all");
  const router = useRouter();
  const searchParams = useSearchParams();
  const [groupFilter, setGroupFilter] = useState(searchParams.get("groupId") || "all");
  const [tagFilter, setTagFilter] = useState("");


  const dropdownItemStyle = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 12px",
    borderRadius: 8,
    border: "none",
    background: "transparent",
    color: "var(--color-text)",
    fontSize: 12.5,
    fontWeight: 500,
    cursor: "pointer",
    textAlign: "left" as const,
    transition: "background-color 0.15s",
  };

  const { data: groups = [] } = useQuery({
    queryKey: ["lead-groups", activeAgent?._id],
    queryFn: () => listLeadGroups(activeAgent!._id),
    enabled: !!activeAgent,
  });
  const activeGroup = groups.find((g) => g._id === groupFilter);

  function selectGroup(groupId: string) {
    setGroupFilter(groupId);
    setPage(1);
    const params = new URLSearchParams(window.location.search);
    if (groupId === "all") params.delete("groupId");
    else params.set("groupId", groupId);
    const qs = params.toString();
    router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  }

  const { data: sequences } = useQuery<any[]>({
    queryKey: ["sequences", activeAgent?._id],
    queryFn: () => crmFetch(`/api/sequences?agentId=${activeAgent!._id}`).then((r) => r.json()),
    enabled: !!activeAgent,
  });
  useEffect(() => {
    setSequence(sequences?.[0] ?? null);
  }, [sequences]);

  // While a run is in flight for this agent, refresh lead statuses in the
  // background so the table shows live "sending…" highlights and results.
  const campaignRunning = !!activeCampaign
    && activeCampaign.agentId === activeAgent?._id
    && (activeCampaign.status === "pending" || activeCampaign.status === "running");

  const leadsQuery = useQuery<LeadsResponse>({
    queryKey: [
      "leads", activeAgent?._id, trashView, statusFilter, sourceFilter, channelFilter,
      locationFilter, addedDateFilter, outreachFilter, jobTitleFilter, websiteFilter,
      search, missingContact, page, pageSize, groupFilter, tagFilter,
    ],
    queryFn: () => {
      const params = new URLSearchParams({
        agentId: activeAgent!._id,
        page: String(page),
        limit: String(pageSize),
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      });
      if (trashView) params.set("trashed", "1");
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (sourceFilter !== "all") params.set("source", sourceFilter);
      if (channelFilter !== "all") params.set("channel", channelFilter);
      if (locationFilter !== "all") params.set("location", locationFilter);
      if (addedDateFilter !== "all") params.set("addedDate", addedDateFilter);
      if (outreachFilter !== "all") params.set("outreachStatus", outreachFilter);
      if (jobTitleFilter !== "all") params.set("jobTitle", jobTitleFilter);
      if (websiteFilter !== "all") params.set("website", websiteFilter);
      if (search) params.set("q", search);
      if (missingContact) params.set("missingContact", "true");
      if (groupFilter !== "all") params.set("groupId", groupFilter);
      if (tagFilter.trim()) params.set("tag", tagFilter.trim());
      return crmFetch(`/api/leads?${params}`).then(async (r) => {
        const body = await r.json();
        // A group deleted in another tab: drop the filter instead of showing an error forever.
        if (r.status === 404 && groupFilter !== "all") selectGroup("all");
        return body;
      });
    },
    enabled: !!activeAgent,
    staleTime: 0,
    // Keeps the current rows on screen while the next page / filter loads, and
    // makes the query the single in-flight source — no stale response can land
    // out of order over a newer one.
    placeholderData: keepPreviousData,
    refetchInterval: campaignRunning ? 3000 : false,
  });

  const isLoading = leadsQuery.isPending;
  const data = leadsQuery.data;

  // Project the response into the store + local view state.
  useEffect(() => {
    if (!data) return;

    setLeads((prev: Lead[]) => {
      return data.leads ?? [];
    });
    setTotal(data.total ?? 0);
    setStatusCounts(data.statusCounts ?? {});
    setRemainingEligible(data.remainingEligible ?? 0);
    if (data.jobTitles) setJobTitles(data.jobTitles);

    // Sync-batch options: distinct days leads were added, newest first.
    setDateOptions(
      (data.dateOptions ?? []).map(({ value, count }) => ({
        value,
        count,
        label: new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      }))
    );

    // Deleting the last rows of a page can strand us past the end.
    if (data.total > 0 && page > data.totalPages) setPage(data.totalPages);
  }, [data, page, setLeads]);

  // Callers that need fresh rows after a mutation (delete, start run, sync).
  const fetchLeads = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["leads"] });
    queryClient.invalidateQueries({ queryKey: ["lead-groups"] });
    leadsQuery.refetch();
  }, [queryClient, leadsQuery]);

  // Infinite Scroll Observer removed for pagination

  // Any filter change invalidates the current offset — go back to the first page.
  useEffect(() => {
    setPage(1);
  }, [trashView, statusFilter, sourceFilter, channelFilter, locationFilter, addedDateFilter, outreachFilter, jobTitleFilter, websiteFilter, search, missingContact, pageSize, activeAgent?._id]);

  // Listen for sync completion events across the application
  useEffect(() => {
    const handleSync = () => {
      fetchLeads();
    };
    window.addEventListener("crm:leads-synced", handleSync);
    window.addEventListener("crm:data-changed", handleSync);
    return () => {
      window.removeEventListener("crm:leads-synced", handleSync);
      window.removeEventListener("crm:data-changed", handleSync);
    };
  }, [fetchLeads]);

  // An Apify sync just finished — pull in whatever it imported.
  const prevSyncing = useRef(syncing);
  useEffect(() => {
    if (prevSyncing.current && !syncing) fetchLeads();
    prevSyncing.current = syncing;
  }, [syncing, fetchLeads]);

  // A finished run leaves the table showing mid-run statuses — pull the final ones.
  const prevCampaignRunning = useRef(campaignRunning);
  useEffect(() => {
    if (prevCampaignRunning.current && !campaignRunning) fetchLeads();
    prevCampaignRunning.current = campaignRunning;
  }, [campaignRunning, fetchLeads]);

  const { data: agentSettings } = useQuery<any>({
    queryKey: ["settings", activeAgent?._id],
    queryFn: () => crmFetch(`/api/settings?agentId=${activeAgent!._id}`).then((r) => r.json()),
    enabled: !!activeAgent,
  });
  useEffect(() => {
    if (!agentSettings) return;
    let locsList: { name: string; active: boolean }[] = [];
    try {
      if (agentSettings.leadLocations) {
        locsList = JSON.parse(agentSettings.leadLocations);
      } else if (agentSettings.leadLocation) {
        locsList = [{ name: agentSettings.leadLocation, active: true }];
      }
    } catch {
      locsList = [];
    }
    setLocations(locsList);
  }, [agentSettings]);

  async function handleAddLocation(name: string) {
    if (!activeAgent) return;
    const cleanName = name.trim();
    if (!cleanName) return;
    if (locations.some((l) => l.name.toLowerCase() === cleanName.toLowerCase())) {
      showToast("Location already exists", "error");
      return;
    }
    const updated = [...locations, { name: cleanName, active: true }];
    setLocations(updated);

    const serialized = JSON.stringify(updated);
    const firstActive = updated.find(l => l.active)?.name || updated[0]?.name || "";
    try {
      await crmFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId: activeAgent._id,
          settings: {
            leadLocations: serialized,
            leadLocation: firstActive,
          },
        }),
      });
      showToast(`Scraping location "${cleanName}" added!`);
    } catch {
      showToast("Failed to save location", "error");
    }
  }

  // loading state — table with skeleton rows (no full-screen spinner)


  async function handleRun() {
    if (!activeAgent || starting) return;
    setStarting(true);
    try {
      const res = await startManualRun(activeAgent._id, runCount, activeGroup?._id);
      setActiveCampaign(res.campaign);
      setCampaignPanelOpen(true);
      setRunOpen(false);
      if (res.alreadyRunning) {
        showToast("A run is already in progress — showing its live status.");
      } else {
        showToast(`Outreach started for ${res.campaign.total} lead${res.campaign.total !== 1 ? "s" : ""} — ${res.remainingEligible} more remaining.`, "success");
      }
      fetchLeads();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not start the run.", "error");
    } finally {
      setStarting(false);
    }
  }

  async function startOutreach(lead: Lead) {
    if (activeAgent?.status === "inactive") {
      showToast("Your agent is currently unpublished. Please publish the agent from the top bar first.", "error");
      return;
    }
    // Edge case: don't silently double-message someone who was already contacted.
    if (lead.outreachStatus === "sent" || lead.status !== "new") {
      const when = lead.lastContactedAt
        ? `on ${new Date(lead.lastContactedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
        : "earlier";
      const again = await askConfirm({
        title: `${lead.fullName} was already outreached ${when}.`,
        message: "Send them another message anyway?",
        confirmLabel: "Send anyway",
      });
      if (!again) {
        showToast(`${lead.fullName} was already outreached ${when} — skipped.`, "error");
        return;
      }
    }
    if (lead.outreachStatus === "sending" || lead.outreachStatus === "pending") {
      showToast(`${lead.fullName} is already queued in the current run.`, "error");
      return;
    }
    showToast(`Generating AI outreach for ${lead.firstName}...`);
    try {
      const data = await startLeadOutreach(lead._id, activeAgent?.name || "our team");

      if (data.sent) {
        updateLead(lead._id, { 
          status: "in_outreach", 
          outreachStatus: "sent", 
          lastContactedAt: new Date().toISOString() 
        });
        showToast(
          data.channel === "call"
            ? `📞 AI call started to ${lead.fullName} — follow it in Voice or the lead's Call tab`
            : data.channel === "whatsapp"
              ? `WhatsApp message sent to ${lead.fullName}`
              : data.channel === "sms"
                ? `SMS sent to ${lead.fullName}`
                : `AI email sent to ${lead.fullName}!`,
          "success"
        );
      } else if (data.skipped) {
        updateLead(lead._id, { outreachStatus: "none" });
        showToast(data.reason ?? `Outreach already in progress for ${lead.fullName}.`, "error");
      } else {
        updateLead(lead._id, { outreachStatus: "failed", lastOutreachError: data.reason || "Outreach failed" });
        showToast(`Outreach failed: ${data.reason || "Unknown error"}`, "error");
      }
    } catch (err: unknown) {
      const reason = err instanceof ApiError && err.payload && typeof err.payload === "object"
        ? ((err.payload as { error?: string }).error ?? err.message)
        : err instanceof Error ? err.message : String(err);
      updateLead(lead._id, { outreachStatus: "failed", lastOutreachError: reason });
      showToast(`Error: ${reason}`, "error");
    }
  }

  async function markAsBooked(lead: Lead) {
    try {
      const res = await crmFetch(`/api/leads/${lead._id}/mark-booked`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Failed");
      updateLead(lead._id, { status: "meeting_booked" });
      showToast(`✅ Meeting booked for ${lead.fullName}!`, "success");
    } catch {
      showToast("Failed to mark as booked", "error");
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function clearSelection(ids: string[]) {
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }

  async function trashLeads(ids: string[], opts: { confirmLabel?: string } = {}) {
    if (!activeAgent || ids.length === 0 || deleting) return;
    const label = opts.confirmLabel ?? `${ids.length} lead${ids.length !== 1 ? "s" : ""}`;
    if (!(await askConfirm({
      title: `Move ${label} to Trash?`,
      message: `You can restore ${ids.length === 1 ? "it" : "them"} later.`,
      confirmLabel: "Move to Trash",
      danger: true,
    }))) return;
    setDeleting(true);
    // Optimistic: drop from the active table immediately (also fixes agent leadCount).
    removeLeads(ids);
    clearSelection(ids);
    try {
      const { deleted } = await deleteLeads(activeAgent._id, ids);
      showToast(`Moved ${deleted} lead${deleted !== 1 ? "s" : ""} to Trash`, "success");
      fetchLeads(); // refill the page from the server
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to delete leads", "error");
      fetchLeads(); // reconcile if the server rejected the delete
    } finally {
      setDeleting(false);
    }
  }

  async function restoreSelected(ids: string[]) {
    if (!activeAgent || ids.length === 0 || deleting) return;
    setDeleting(true);
    setLeads(leads.filter((l) => !ids.includes(l._id))); // optimistic: leave the Trash list
    clearSelection(ids);
    try {
      const { restored } = await restoreLeads(activeAgent._id, ids);
      updateAgentLeadCount(activeAgent._id, activeAgent.leadCount + restored);
      showToast(`Restored ${restored} lead${restored !== 1 ? "s" : ""}`, "success");
      fetchLeads(); // refill the page from the server
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to restore leads", "error");
      fetchLeads();
    } finally {
      setDeleting(false);
    }
  }

  async function deleteForever(ids: string[], opts: { confirmLabel?: string } = {}) {
    if (!activeAgent || ids.length === 0 || deleting) return;
    const label = opts.confirmLabel ?? `${ids.length} lead${ids.length !== 1 ? "s" : ""}`;
    if (!(await askConfirm({
      title: `Permanently delete ${label}?`,
      message: "This also removes their conversations and cannot be undone.",
      confirmLabel: "Delete forever",
      danger: true,
    }))) return;
    setDeleting(true);
    setLeads(leads.filter((l) => !ids.includes(l._id))); // optimistic: leave the Trash list
    clearSelection(ids);
    try {
      const { deleted } = await permanentlyDeleteLeads(activeAgent._id, ids);
      showToast(`Permanently deleted ${deleted} lead${deleted !== 1 ? "s" : ""}`, "success");
      fetchLeads(); // refill the page from the server
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Failed to delete leads", "error");
      fetchLeads();
    } finally {
      setDeleting(false);
    }
  }

  async function cleanupIncomplete() {
    if (!activeAgent) return;
    if (!(await askConfirm({
      title: "Delete all leads missing an email or phone number?",
      message: "This cannot be undone.",
      confirmLabel: "Delete them",
      danger: true,
    }))) return;
    const res = await crmFetch(`/api/leads?agentId=${activeAgent._id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      showToast(`Removed ${data.deleted} incomplete lead${data.deleted !== 1 ? "s" : ""}`, "success");
      fetchLeads();
      if (activeAgent) {
        const newCount = Math.max(0, activeAgent.leadCount - data.deleted);
        updateAgentLeadCount(activeAgent._id, newCount);
      }
    } else {
      showToast(data.error ?? "Cleanup failed", "error");
    }
  }

  async function bulkStartOutreach() {
    if (activeAgent?.status === "inactive") {
      showToast("Your agent is currently unpublished. Please publish the agent from the top bar first.", "error");
      return;
    }
    const ids = Array.from(selected);
    showToast(`Starting AI outreach for ${ids.length} leads...`);

    const failures: { id: string; reason: string }[] = [];
    let sent = 0;

    // Cap parallel sends so we don't hammer the AI/SMTP providers.
    await mapWithConcurrency(ids, 3, async (id) => {
      updateLead(id, { outreachStatus: "sending" });
      try {
        const data = await startLeadOutreach(id, activeAgent?.name || "our team");
        if (data.sent) {
          sent++;
          updateLead(id, { 
            status: "in_outreach", 
            outreachStatus: "sent", 
            lastContactedAt: new Date().toISOString() 
          });
        } else {
          failures.push({ id, reason: data.reason ?? "Skipped" });
          updateLead(id, { 
            outreachStatus: data.skipped ? "none" : "failed", 
            lastOutreachError: data.reason ?? "Skipped" 
          });
        }
      } catch (err) {
        const reason = err instanceof ApiError && err.payload && typeof err.payload === "object"
          ? ((err.payload as { error?: string }).error ?? err.message)
          : err instanceof Error ? err.message : String(err);
        failures.push({ id, reason });
        updateLead(id, { outreachStatus: "failed", lastOutreachError: reason });
      }
    });

    if (failures.length > 0) {
      const names = failures
        .map((f) => leads.find((l) => l._id === f.id)?.fullName ?? "Unknown")
        .slice(0, 3)
        .join(", ");
      showToast(
        `${sent} sent, ${failures.length} failed (${names}${failures.length > 3 ? "…" : ""}): ${failures[0].reason}`,
        "error"
      );
    } else {
      showToast(`Successfully sent ${sent} AI message${sent !== 1 ? "s" : ""}!`, "success");
    }
    setSelected(new Set());
  }

  const primaryChannel = (lead: Lead): Channel =>
    (lead.channels?.[0] as Channel) ?? "whatsapp";

  return (
    <div style={{ padding: "18px 24px 14px", height: "100%", minHeight: 0, display: "flex", flexDirection: "column", background: "var(--color-bg)" }}>
      {/* Page Header */}
      <div style={{ marginBottom: 12, display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.02em", margin: 0 }}>
          {trashView ? "🗑 Trash" : "Leads"}
        </h1>
        <p style={{ fontSize: 12.5, color: "var(--color-text3)", margin: 0, fontWeight: 400 }}>
          {trashView ? "Deleted leads — restore or permanently remove" : `${total > 0 ? `${total.toLocaleString()} leads · ` : ""}manage contacts and start outreach`}
        </p>
      </div>


      {/* Unified Compact Toolbar on a Single Line */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 }}>
        {/* Status pill tabs */}
        <div
          style={{
            display: "flex",
            gap: 4,
            padding: 3,
            background: "var(--color-bg2)",
            border: "1px solid var(--color-bg4)",
            borderRadius: 12,
            overflowX: "auto",
            flexWrap: "nowrap",
          }}
        >
          {STATUS_TABS.map((tab) => {
            const count = statusCounts[tab.value] ?? 0;
            const isActive = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                onClick={() => setStatusFilter(tab.value)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  padding: "4px 10px",
                  borderRadius: 8,
                  border: isActive ? "1px solid rgba(31,122,58,0.15)" : "1px solid transparent",
                  background: isActive ? "var(--color-primary-subtle)" : "transparent",
                  color: isActive ? "var(--color-primary-light)" : "var(--color-text3)",
                  fontSize: 12,
                  fontWeight: isActive ? 700 : 500,
                  cursor: "pointer",
                  transition: "all var(--transition-fast)",
                  whiteSpace: "nowrap",
                }}
              >
                {tab.label}
                <span
                  style={{
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: "1px 5px",
                    borderRadius: 99,
                    background: isActive ? "rgba(31,122,58,0.12)" : "var(--color-bg3)",
                    color: isActive ? "var(--color-primary-light)" : "var(--color-text4)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Toolbar controls (Search + Run + Filters + Actions) */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {/* Search Input */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 10px",
              borderRadius: 8,
              background: "var(--color-bg2)",
              border: "1px solid var(--color-bg4)",
              width: 180,
              boxShadow: "var(--shadow-xs)",
            }}
          >
            <IconSearch size={13} style={{ color: "var(--color-text4)", flexShrink: 0 }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              style={{ background: "transparent", border: "none", outline: "none", fontSize: 12, color: "var(--color-text)", width: "100%" }}
            />
          </div>

          {/* Run button */}
          {!trashView && (
            <div style={{ position: "relative" }}>
              <button
                onClick={() => setRunOpen((v) => !v)}
                disabled={campaignRunning}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border-none text-white cursor-pointer"
                style={{
                  background: campaignRunning ? "#94a3b8" : "linear-gradient(135deg,#22c97a,#10b981)",
                  height: 30,
                }}
              >
                <IconPlayerPlay size={13} />
                {campaignRunning ? "Running…" : `Run (${remainingEligible})`}
              </button>
              {runOpen && !campaignRunning && (
                <div
                  className="absolute right-0 mt-2 w-64 rounded-xl border bg-bg2 p-3 shadow-lg z-50 text-text"
                  style={{ borderColor: "#e2e8f0" }}
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text3 m-0 mb-2">Start outreach run</p>
                  <p className="text-[12px] text-text2 m-0 mb-2">
                    {remainingEligible} lead{remainingEligible !== 1 ? "s" : ""} left{activeGroup ? <> in <b>{activeGroup.name}</b></> : ""}. How many to contact?
                  </p>
                  <div className="flex items-center gap-2 mb-2">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(remainingEligible, 1)}
                      value={runCount}
                      onChange={(e) => setRunCount(Math.max(1, parseInt(e.target.value || "1", 10)))}
                      className="form-input w-20 text-[13px]"
                      style={{ padding: "4px 8px" }}
                    />
                    {[10, 15].map((n) => (
                      <button
                        key={n}
                        onClick={() => setRunCount(n)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold border border-bg4 bg-bg2 text-text2 cursor-pointer hover:bg-bg3"
                      >
                        {n}
                      </button>
                    ))}
                    <button
                      onClick={() => setRunCount(Math.max(remainingEligible, 1))}
                      className="px-2 py-1 rounded-md text-[11px] font-semibold border border-bg4 bg-bg2 text-text2 cursor-pointer hover:bg-bg3"
                    >
                      All
                    </button>
                  </div>
                  <button
                    onClick={handleRun}
                    disabled={starting || remainingEligible === 0}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-semibold text-white border-none cursor-pointer"
                    style={{ background: "#10b981", opacity: starting || remainingEligible === 0 ? 0.6 : 1 }}
                  >
                    <IconPlayerPlay size={13} />
                    {starting ? "Starting…" : `Start ${Math.min(runCount, Math.max(remainingEligible, 1))} now`}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Show / hide columns */}
          <div style={{ position: "relative" }}>
            <button
              onClick={() => { setColumnsOpen(!columnsOpen); setFiltersOpen(false); setActionsOpen(false); }}
              title="Show or hide columns"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer"
              style={{
                background: columnsOpen ? "var(--color-primary-subtle)" : "var(--color-bg2)",
                borderColor: columnsOpen ? "var(--color-primary-light)" : "var(--color-bg4)",
                color: columnsOpen ? "var(--color-primary-light)" : "var(--color-text2)",
                height: 30,
              }}
            >
              <IconColumns3 size={14} /> Columns{hiddenCols.size > 0 ? ` (${OPTIONAL_COLUMNS.length - hiddenCols.size}/${OPTIONAL_COLUMNS.length})` : ""}
            </button>
            {columnsOpen && (
              <div
                className="absolute right-0 mt-2 w-52 rounded-xl border p-2 shadow-xl z-50 flex flex-col"
                style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)" }}
              >
                <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase", padding: "4px 8px" }}>Show columns</span>
                <label className="flex items-center gap-2 px-2 py-1.5 rounded-md text-[12.5px]" style={{ color: "var(--color-text3)" }}>
                  <input type="checkbox" checked disabled /> Name
                </label>
                {OPTIONAL_COLUMNS.map((col) => (
                  <label key={col} className="flex items-center gap-2 px-2 py-1.5 rounded-md text-[12.5px] cursor-pointer hover:bg-bg3" style={{ color: "var(--color-text2)" }}>
                    <input type="checkbox" className="accent-[#6c63ff] cursor-pointer" checked={show(col)} onChange={() => toggleColumn(col)} /> {col}
                  </label>
                ))}
                {hiddenCols.size > 0 && (
                  <button
                    type="button"
                    className="mt-1 text-[12px] font-semibold rounded-md px-2 py-1.5 text-left cursor-pointer hover:bg-bg3"
                    style={{ background: "transparent", border: "none", color: "var(--color-primary-light)" }}
                    onClick={() => { setHiddenCols(new Set()); try { localStorage.removeItem(HIDDEN_COLS_KEY); } catch { /* ignore */ } }}
                  >
                    Show all
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Filters Toggle Popover */}
          <div style={{ position: "relative" }}>
            <button
              onClick={() => { setFiltersOpen(!filtersOpen); setActionsOpen(false); setColumnsOpen(false); }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer"
              style={{
                background: filtersOpen ? "var(--color-primary-subtle)" : "var(--color-bg2)",
                borderColor: filtersOpen ? "var(--color-primary-light)" : "var(--color-bg4)",
                color: filtersOpen ? "var(--color-primary-light)" : "var(--color-text2)",
                height: 30,
              }}
            >
              Filters ⚙
            </button>
            {filtersOpen && (
              <div
                className="absolute right-0 mt-2 w-72 rounded-xl border bg-bg2 p-4 shadow-xl z-50 flex flex-col gap-3"
                style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)", maxHeight: "80vh", overflowY: "auto" }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Source</label>
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">All sources</option>
                    <option value="Google Maps">Google Maps</option>
                    <option value="LinkedIn">LinkedIn</option>
                    <option value="JustDial">JustDial</option>
                    <option value="Manual">Manual</option>
                    <option value="Apify">Lead search</option>
                    <option value="Referral">Referral</option>
                    <option value="LLM">AI search</option>
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Channel</label>
                  <select
                    value={channelFilter}
                    onChange={(e) => setChannelFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">All channels</option>
                    <option value="email">Email</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="sms">SMS</option>
                    <option value="call">Call</option>
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Location</label>
                  <select
                    value={locationFilter}
                    onChange={(e) => setLocationFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">All locations</option>
                    {locations.map((loc) => (
                      <option key={loc.name} value={loc.name}>
                        {loc.name} {!loc.active && "(Inactive)"}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Sync Date</label>
                  <select
                    value={addedDateFilter}
                    onChange={(e) => setAddedDateFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">All sync dates</option>
                    {dateOptions.map((d) => (
                      <option key={d.value} value={d.value}>
                        Added {d.label} ({d.count})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Outreach Status</label>
                  <select
                    value={outreachFilter}
                    onChange={(e) => setOutreachFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">All outreach</option>
                    <option value="none">Not started</option>
                    <option value="pending">Queued</option>
                    <option value="sending">Sending now</option>
                    <option value="sent">Outreached ✓</option>
                    <option value="failed">Failed ✗</option>
                  </select>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Business Type</label>
                    {jobTitleFilter !== "all" && (
                      <button
                        onClick={() => setJobTitleFilter("all")}
                        style={{ background: "none", border: "none", color: "var(--color-primary-light)", fontSize: 11, fontWeight: 600, cursor: "pointer", padding: 0 }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    list="business-types"
                    value={jobTitleFilter === "all" ? "" : jobTitleFilter}
                    onChange={(e) => setJobTitleFilter(e.target.value || "all")}
                    placeholder="Search or type business type..."
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)", padding: "7px 10px", borderRadius: 8, fontSize: 13 }}
                  />
                  <datalist id="business-types">
                    {jobTitles.map((title) => (
                      <option key={title} value={title} />
                    ))}
                  </datalist>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Tag</label>
                  <input
                    value={tagFilter}
                    onChange={(e) => { setTagFilter(e.target.value); setPage(1); }}
                    placeholder="e.g. decision-maker"
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: "var(--color-text3)", textTransform: "uppercase" }}>Website</label>
                  <select
                    value={websiteFilter}
                    onChange={(e) => setWebsiteFilter(e.target.value)}
                    className="form-input w-full"
                    style={{ background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text)" }}
                  >
                    <option value="all">Both (All)</option>
                    <option value="yes">Has Website (Yes)</option>
                    <option value="no">No Website (No)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Actions Dropdown Toggle */}
          <div style={{ position: "relative" }}>
            <button
              onClick={() => { setActionsOpen(!actionsOpen); setFiltersOpen(false); }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all duration-150 cursor-pointer"
              style={{
                background: actionsOpen ? "var(--color-primary-subtle)" : "var(--color-bg2)",
                borderColor: actionsOpen ? "var(--color-primary-light)" : "var(--color-bg4)",
                color: actionsOpen ? "var(--color-primary-light)" : "var(--color-text2)",
                height: 30,
              }}
            >
              Actions ▾
            </button>
            {actionsOpen && (
              <div
                className="absolute right-0 mt-2 w-48 rounded-xl border bg-bg2 p-1.5 shadow-xl z-50 flex flex-col gap-0.5"
                style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)" }}
              >
                <button
                  onClick={() => { setActionsOpen(false); onAddLead(); }}
                  style={dropdownItemStyle}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "var(--color-bg3)"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "transparent"}
                >
                  <IconPlus size={13} /> Add manually
                </button>
                <button
                  style={dropdownItemStyle}
                  onClick={() => { setActionsOpen(false); }} // triggers topbar sync click
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "var(--color-bg3)"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "transparent"}
                >
                  <IconRefresh size={13} /> Sync sources
                </button>
                <button
                  onClick={() => { setActionsOpen(false); setMissingContact((v) => !v); }}
                  style={{
                    ...dropdownItemStyle,
                    color: missingContact ? "var(--color-red)" : undefined,
                    background: missingContact ? "var(--color-red-bg)" : undefined,
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = missingContact ? "rgba(239,68,68,0.15)" : "var(--color-bg3)"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = missingContact ? "var(--color-red-bg)" : "transparent"}
                >
                  <IconAlertCircle size={13} /> {missingContact ? "Show all contacts" : "Show no contact"}
                </button>
                <button
                  onClick={() => { setActionsOpen(false); cleanupIncomplete(); }}
                  style={{ ...dropdownItemStyle, color: "#ff6b6b" }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = "var(--color-bg3)"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = "transparent"}
                >
                  <IconTrash size={13} /> Clean up
                </button>
                <button
                  onClick={() => { setActionsOpen(false); setTrashView((v) => !v); setSelected(new Set()); }}
                  style={{
                    ...dropdownItemStyle,
                    color: trashView ? "var(--color-primary-light)" : undefined,
                    background: trashView ? "var(--color-primary-subtle)" : undefined,
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = trashView ? "rgba(31,122,58,0.15)" : "var(--color-bg3)"}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = trashView ? "var(--color-primary-subtle)" : "transparent"}
                >
                  <IconTrash size={13} /> {trashView ? "Viewing Active" : "Viewing Trash"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {!trashView && (
        <LeadGroupBar
          groups={groups}
          activeGroupId={groupFilter}
          onSelect={selectGroup}
          onManage={() => activeAgent && router.push(`/settings/${activeAgent._id}?tab=groups`)}
        />
      )}

      {/* Bulk action bar — slides in when items selected */}
      {selected.size > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "10px 16px",
            marginBottom: 8,
            background: "var(--color-primary-subtle)",
            border: "1px solid rgba(31,122,58,0.2)",
            borderRadius: "var(--radius-xl) var(--radius-xl) 0 0",
            animation: "slideDown 150ms ease both",
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: "var(--radius-md)",
              background: "var(--color-primary-subtle)",
              border: "1px solid rgba(31,122,58,0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--color-primary-light)",
            }}
          >
            <IconCheck size={12} />
          </span>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--color-primary-light)" }}>
            {selected.size} lead{selected.size > 1 ? "s" : ""} selected
          </span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            {trashView ? (
              <>
                <button
                  className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg font-semibold !border-none !text-white bg-gradient-to-br from-emerald-500 to-green-500 hover:brightness-105 transition-all duration-200 ease-out whitespace-nowrap disabled:opacity-60"
                  onClick={() => restoreSelected(Array.from(selected))}
                  disabled={deleting}
                  title="Restore selected leads"
                >
                  <IconRestore size={13} /> Restore
                </button>
                <button
                  className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg font-semibold border transition-all duration-200 ease-out whitespace-nowrap disabled:opacity-60"
                  style={{ background: "rgba(255,107,107,0.08)", borderColor: "rgba(255,107,107,0.3)", color: "#ff6b6b" }}
                  onClick={() => deleteForever(Array.from(selected))}
                  disabled={deleting}
                  title="Permanently delete selected leads"
                >
                  <IconTrashX size={13} /> Delete forever
                </button>
              </>
            ) : (
              <>
                {activeAgent && (
                  <BulkGroupActions agentId={activeAgent._id} selectedIds={Array.from(selected)} groups={groups} onDone={fetchLeads} />
                )}
                <button className="inline-flex items-center justify-center gap-1.5 px-4 py-[9px] rounded-xl text-[13px] font-semibold bg-gradient-to-br from-indigo-600 to-indigo-500 !border-none !text-white hover:brightness-105 transition-all duration-200 ease-out !px-3 !py-[7px] !text-xs !rounded-lg whitespace-nowrap" onClick={bulkStartOutreach}>
                  <IconPlayerPlay size={13} /> Start outreach
                </button>
                <button
                  className="inline-flex items-center justify-center gap-1.5 !px-3 !py-[7px] !text-xs !rounded-lg font-semibold border transition-all duration-200 ease-out whitespace-nowrap disabled:opacity-60"
                  style={{ background: "rgba(255,107,107,0.08)", borderColor: "rgba(255,107,107,0.3)", color: "#ff6b6b" }}
                  onClick={() => trashLeads(Array.from(selected))}
                  disabled={deleting}
                  title="Move selected leads to Trash"
                >
                  <IconTrash size={13} /> Delete
                </button>
              </>
            )}
            <button className="inline-flex items-center justify-center gap-1.5 px-4 py-[9px] rounded-xl text-[13px] font-semibold border border-bg4 bg-bg2 text-text2 transition-all duration-200 ease-out hover:bg-bg3 !px-3 !py-[7px] !text-xs !rounded-lg whitespace-nowrap" onClick={() => setSelected(new Set())}>
              <IconX size={13} /> Deselect
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      {/* Only the rows scroll; header, toolbar and pagination stay in place. */}
      <div className="card" style={{ padding: 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div className="table-scroll" style={{ overflow: "auto", flex: 1, minHeight: 0 }}>
        <table className="data-table" style={{ minWidth: 1180, tableLayout: "fixed" }}>
          <thead>
            <tr>
              <th className="px-3 py-2.5 text-left" style={{ width: 40 }}>
                <input
                  type="checkbox"
                  // Selection survives page changes, so this reflects the visible page only.
                  checked={leads.length > 0 && leads.every((l) => selected.has(l._id))}
                  onChange={(e) => {
                    const pageIds = leads.map((l) => l._id);
                    setSelected((prev) => {
                      const next = new Set(prev);
                      pageIds.forEach((id) => (e.target.checked ? next.add(id) : next.delete(id)));
                      return next;
                    });
                  }}
                  className="accent-[#6c63ff] cursor-pointer"
                  title="Select every lead on this page"
                />
              </th>
              <th className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-widest uppercase whitespace-nowrap" style={{ color: "var(--color-text3)", width: 40 }}>
                Sr
              </th>
              {["Name", ...OPTIONAL_COLUMNS.filter(show)].map((h) => {
                const widthByCol: Record<string, number | undefined> = {
                  Name: 220,
                  Company: 160,
                  Location: 180,
                  Source: 120,
                  Channels: 140,
                  Status: 170,
                  Added: 110,
                  Action: 140,
                };
                return (
                <th
                  key={h}
                  className="px-3 py-2.5 text-left text-[11px] font-semibold tracking-widest uppercase whitespace-nowrap"
                  style={{ color: "var(--color-text3)", minWidth: widthByCol[h], width: widthByCol[h] }}
                >
                  {h}
                </th>
              );
              })}
            </tr>
          </thead>
          <tbody>
            {isLoading && page === 1 && Array.from({ length: 8 }).map((_, i) => (
              <SkeletonTableRow key={`skeleton-${i}`} cols={10} />
            ))}
            {!isLoading && leads.length === 0 && (
              <tr key="empty-leads-state">
                <td colSpan={3 + OPTIONAL_COLUMNS.filter(show).length}>
                  <EmptyState
                    icon={<IconUsers size={24} />}
                    title={trashView ? "Trash is empty" : "No leads found"}
                    description={trashView ? "Deleted leads appear here." : "Add your first lead or sync your lead sources."}
                    compact
                  />
                </td>
              </tr>
            )}
            {leads.map((lead, i) => {
              return (
              <tr
                key={lead._id ? `${lead._id}-${i}` : `lead-${i}`}
                onClick={() => openDrawer(lead, primaryChannel(lead))}
                className={`cursor-pointer transition-colors ${lead.outreachStatus === "sending" ? "animate-pulse" : ""}`}
                style={{
                  background: lead.outreachStatus === "sending"
                    ? "var(--color-primary-subtle)"
                    : selected.has(lead._id) ? "rgba(31,122,58,0.06)" : undefined,
                }}
              >
                <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={selected.has(lead._id)}
                    onChange={() => toggleSelect(lead._id)}
                    className="accent-[#6c63ff] cursor-pointer"
                  />
                </td>
                <td className="px-3 py-2 text-[12px] font-semibold text-text3">
                  {i + 1}
                </td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={lead.fullName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[13px] font-medium truncate max-w-[220px]" title={lead.fullName}>{lead.fullName}</span>
                        {!lead.email && <span title="No email" className="flex shrink-0"><IconMailOff size={13} style={{ color: "#ff6b6b" }} /></span>}
                        {!lead.phone && <span title="No phone" className="flex shrink-0"><IconPhoneOff size={13} style={{ color: "#f5a623" }} /></span>}
                      </div>
                      <div className="text-[11.5px] truncate max-w-[240px]" style={{ color: "var(--color-text3)" }} title={lead.jobTitle}>{lead.jobTitle}</div>
                    </div>
                  </div>
                </td>
                {show("Company") && (
                <td className="px-3 py-2">
                  <div className="text-[13px] truncate max-w-[200px]" style={{ color: "var(--color-text2)" }} title={lead.company}>
                    {lead.website ? (
                      <a
                        href={lead.website.startsWith("http") ? lead.website : `https://${lead.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="hover:underline inline-flex items-center gap-1 transition-colors duration-150"
                        style={{ color: "var(--color-accent2)", fontWeight: 500 }}
                      >
                        <span className="truncate">{lead.company}</span>
                        <IconExternalLink size={12} className="opacity-70 hover:opacity-100 flex-shrink-0" />
                      </a>
                    ) : (
                      lead.company
                    )}
                  </div>
                </td>
                )}
                {show("Location") && (
                <td className="px-3 py-2" style={{ maxWidth: 180 }}>
                  {lead.location ? (
                    <span className="flex items-center gap-1 min-w-0 text-[12px]" style={{ color: "var(--color-text2)" }} title={lead.location}>
                      <IconMapPin size={12} className="shrink-0" style={{ color: "var(--color-text3)" }} />
                      <span className="truncate">{lead.location}</span>
                    </span>
                  ) : (
                    <span style={{ color: "var(--color-text3)", fontSize: 12 }}>—</span>
                  )}
                </td>
                )}
                {show("Source") && (
                <td className="px-3 py-2 whitespace-nowrap"><SourceBadge source={lead.source} llmProvider={lead.llmProvider} /></td>
                )}
                {show("Channels") && (
                <td className="px-3 py-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex items-center gap-1 shrink-0">
                      {(lead.channels ?? []).length === 0 && (
                        <span style={{ color: "var(--color-text3)", fontSize: 12 }}>—</span>
                      )}
                      {(lead.channels ?? []).map((ch) => {
                        const cfg = CHANNEL_ICONS[ch];
                        if (!cfg) return null;
                        return (
                          <div key={ch} className={`w-6 h-6 rounded-[6px] flex items-center justify-center ${cfg.cls}`} title={`${ch} available`}>
                            <cfg.Icon size={13} />
                          </div>
                        );
                      })}
                    </div>
                    {sequence && sequence.steps && sequence.steps.length > 0 && (
                      <div
                        className="flex items-center gap-0.5 pl-1.5 ml-0.5 border-l shrink-0"
                        style={{ borderColor: "var(--color-bg4)" }}
                        title={`Sequence: ${sequence.steps.map((s: { channel: string; order?: number; dayOffset?: number }) => s.channel).join(" → ")}`}
                      >
                        {sequence.steps.map((step: { channel: string; order?: number; dayOffset?: number }, idx: number) => {
                          const cfg = CHANNEL_ICONS[step.channel];
                          if (!cfg) return null;
                          return (
                            <span
                              key={idx}
                              className="inline-flex items-center"
                              style={{ color: step.channel === "whatsapp" ? "#22c97a" : "var(--color-text3)", opacity: 0.85 }}
                            >
                              <cfg.Icon size={11} />
                              {idx < sequence.steps.length - 1 && <span className="mx-0.5 text-[9px]" style={{ color: "var(--color-text4)" }}>→</span>}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </td>
                )}
                {show("Status") && (
                <td className="px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5 max-w-[180px]">
                    <StatusPill status={lead.status} />
                    {lead.outreachStatus === "sending" && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full animate-pulse whitespace-nowrap"
                        style={{ background: "rgba(31,122,58,0.12)", color: "var(--color-primary)", border: "1px solid rgba(31,122,58,0.3)" }}>
                        Sending…
                      </span>
                    )}
                    {lead.outreachStatus === "pending" && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap"
                        style={{ background: "rgba(245,166,35,0.1)", color: "#f5a623", border: "1px solid rgba(245,166,35,0.3)" }}>
                        Queued
                      </span>
                    )}
                    {lead.outreachStatus === "sent" && (
                      <span
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap"
                        style={{ background: "rgba(34,201,122,0.1)", color: "#22c97a", border: "1px solid rgba(34,201,122,0.3)" }}
                        title={lead.lastContactedAt ? `Outreached ${new Date(lead.lastContactedAt).toLocaleString("en-IN")}` : "Outreached"}
                      >
                        ✓ Outreached
                      </span>
                    )}
                    {lead.outreachStatus === "failed" && (
                      <span
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full cursor-help whitespace-nowrap"
                        style={{ background: "rgba(255,107,107,0.1)", color: "#ff6b6b", border: "1px solid rgba(255,107,107,0.3)" }}
                        title={lead.lastOutreachError || "Send failed — will retry on the next run"}
                      >
                        ✗ Failed
                      </span>
                    )}
                  </div>
                </td>
                )}
                {show("Added") && (
                <td className="px-3 py-2 whitespace-nowrap">
                  {lead.createdAt ? (
                    <span className="text-[12px]" style={{ color: "var(--color-text2)" }} title={new Date(lead.createdAt).toLocaleString("en-IN")}>
                      {new Date(lead.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      <span className="ml-1" style={{ color: "var(--color-text3)" }}>
                        {new Date(lead.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })}
                      </span>
                    </span>
                  ) : (
                    <span style={{ color: "var(--color-text3)", fontSize: 11 }}>—</span>
                  )}
                </td>
                )}
                {show("Action") && (
                <td className="px-3 py-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <div className="flex gap-1 items-center flex-nowrap justify-end">
                    {trashView ? (
                      <>
                        <button
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold text-white whitespace-nowrap transition-all duration-150 hover:brightness-105"
                          style={{ width: 30, height: 30, padding: 0, background: "linear-gradient(135deg,#22c97a,#10b981)", border: "none", cursor: "pointer" }}
                          onClick={() => restoreSelected([lead._id])}
                          disabled={deleting}
                          title="Restore this lead"
                        >
                          <IconRestore size={15} />
                        </button>
                        <button
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all duration-150 hover:brightness-95"
                          style={{ width: 30, height: 30, padding: 0, background: "rgba(255,107,107,0.08)", border: "1px solid rgba(255,107,107,0.25)", color: "#ff6b6b", cursor: "pointer" }}
                          onClick={() => deleteForever([lead._id], { confirmLabel: lead.fullName })}
                          disabled={deleting}
                          title="Permanently delete this lead"
                        >
                          <IconTrashX size={15} />
                        </button>
                      </>
                    ) : (
                    <>
                    {lead.status === "new" && (() => {
                      const noContact = !lead.email && !lead.phone;
                      return (
                        <button
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all duration-150"
                          style={{
                            width: 30, height: 30, padding: 0,
                            background: noContact ? "var(--color-bg3)" : "linear-gradient(135deg,var(--color-primary),var(--color-primary-light))",
                            color: noContact ? "var(--color-text3)" : "#fff",
                            border: noContact ? "1px solid var(--color-bg4)" : "none",
                            cursor: noContact ? "not-allowed" : "pointer",
                            opacity: noContact ? 0.6 : 1,
                          }}
                          disabled={noContact}
                          title={noContact ? "No email or phone — add contact info first" : "Start outreach"}
                          aria-label="Start outreach"
                          onClick={() => !noContact && startOutreach(lead)}
                        >
                          <IconPlayerPlay size={15} />
                        </button>
                      );
                    })()}
                    {lead.status === "replied" && (
                      <button
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold text-white whitespace-nowrap transition-all duration-150 hover:brightness-105"
                        style={{ width: 30, height: 30, padding: 0, background: "linear-gradient(135deg,#22c97a,#10b981)", border: "none", cursor: "pointer" }}
                        onClick={() => markAsBooked(lead)}
                        title="Mark as meeting booked"
                        aria-label="Mark as meeting booked"
                      >
                        <IconCalendarCheck size={15} />
                      </button>
                    )}
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all duration-150"
                      style={{ width: 30, height: 30, padding: 0, background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text2)", cursor: "pointer" }}
                      onClick={() => openDrawer(lead, primaryChannel(lead))}
                      title="Open conversation"
                      aria-label="Open conversation"
                    >
                      <IconMessageCircle size={15} />
                    </button>
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg text-[11.5px] font-semibold whitespace-nowrap transition-all duration-150"
                      style={{ width: 30, height: 30, padding: 0, background: "var(--color-bg3)", border: "1px solid var(--color-bg4)", color: "var(--color-text2)", cursor: "pointer" }}
                      onClick={() => setDetailLead(lead)}
                      title="View details"
                      aria-label="View details"
                    >
                      <IconEye size={15} />
                    </button>
                    <button
                      className="inline-flex items-center justify-center rounded-lg transition-all duration-150 hover:brightness-95"
                      style={{ width: 30, height: 30, padding: 0, background: "rgba(255,107,107,0.08)", border: "1px solid rgba(255,107,107,0.25)", color: "#ff6b6b", cursor: "pointer" }}
                      onClick={() => trashLeads([lead._id], { confirmLabel: lead.fullName })}
                      disabled={deleting}
                      title="Move this lead to Trash"
                    >
                      <IconTrash size={15} />
                    </button>
                    </>
                    )}
                  </div>
                </td>
                )}
              </tr>
            )})}
          </tbody>
        </table>
        </div>
        <div className="relative flex items-center justify-between py-2.5 px-4 border-t border-[var(--color-bg4)]">
          <div className="text-[13px] font-medium text-text3 dark:text-text3">
            Showing <span className="font-semibold text-text2 dark:text-text4">{leads.length}</span> of <span className="font-semibold text-text2 dark:text-text4">{total}</span> {trashView ? "trashed leads" : "leads"}
          </div>
          
          {total > 0 && Math.ceil(total / pageSize) > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border bg-bg2 text-text2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:bg-bg3 transition-colors"
                style={{ borderColor: "var(--color-bg4)" }}
              >
                Prev
              </button>
              
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.ceil(total / pageSize) }, (_, i) => i + 1)
                  .filter(p => p === 1 || p === Math.ceil(total / pageSize) || Math.abs(p - page) <= 1)
                  .map((p, i, arr) => (
                    <React.Fragment key={p}>
                      {i > 0 && arr[i - 1] !== p - 1 && <span className="text-text4 px-1">...</span>}
                      <button
                        onClick={() => setPage(p)}
                        className={`w-8 h-8 flex items-center justify-center rounded-lg text-[12.5px] font-semibold cursor-pointer transition-colors ${
                          page === p
                            ? "border-none text-white shadow-sm"
                            : "bg-transparent text-text2 border border-transparent hover:bg-bg3 hover:border-[var(--color-bg4)]"
                        }`}
                        style={{
                          background: page === p ? "var(--color-primary-light)" : "transparent",
                        }}
                      >
                        {p}
                      </button>
                    </React.Fragment>
                  ))}
              </div>

              <button
                onClick={() => setPage(p => Math.min(Math.ceil(total / pageSize), p + 1))}
                disabled={page === Math.ceil(total / pageSize)}
                className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border bg-bg2 text-text2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:bg-bg3 transition-colors"
                style={{ borderColor: "var(--color-bg4)" }}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {detailLead && (
        <LeadDetailPanel
          lead={detailLead}
          onClose={() => setDetailLead(null)}
          onStartOutreach={(lead) => { startOutreach(lead); setDetailLead(null); }}
        />
      )}
    </div>
  );
}
