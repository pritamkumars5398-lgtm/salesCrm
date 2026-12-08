"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconPencilPlus, IconInbox, IconSend, IconPlayerStop, IconX } from "@tabler/icons-react";
import type { Channel, Lead } from "@/store/types";
import InboxLeadList, { type InboxItem } from "./InboxLeadList";
import ChannelConversationThread from "./ChannelConversationThread";
import ComposeEmailModal from "./ComposeEmailModal";
import BulkWhatsAppTemplateModal from "./BulkWhatsAppTemplateModal";
import GroupFilterSelect from "@/components/leads/GroupFilterSelect";
import { startLeadOutreach } from "@/lib/api/leads.api";
import { ApiError } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";

const CHANNEL_META: Record<string, { color: string; requires: "email" | "phone"; sendLabel: string }> = {
  whatsapp: { color: "#22c97a", requires: "phone", sendLabel: "Send WhatsApp" },
  email: { color: "#4dabf7", requires: "email", sendLabel: "Send email" },
  sms: { color: "#cc99ff", requires: "phone", sendLabel: "Send SMS" },
};

const POLL_MS = 10000;

interface Props {
  channel: Channel;
  agentId: string;
}

export default function ChannelInboxPanel({ channel, agentId }: Props) {
  const meta = CHANNEL_META[channel] ?? CHANNEL_META.whatsapp;
  const { showToast, activeAgent } = useAppStore();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [lastMessages, setLastMessages] = useState<Record<string, InboxItem["lastMessage"]>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [groupId, setGroupId] = useState("");
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [isFetchingMore, setIsFetchingMore] = useState(false);

  // Bulk send - same pattern as Voice "Call selected"
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [run, setRun] = useState<{ total: number; done: number; failed: number; current: string } | null>(null);
  const [waTemplateOpen, setWaTemplateOpen] = useState(false);
  const stopRun = useRef(false);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 500);
    return () => clearTimeout(handler);
  }, [search]);

  // Switching channel clears the pick list
  useEffect(() => {
    setPicked(new Set());
    setRun(null);
    stopRun.current = true;
  }, [channel, agentId]);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function loadInbox(pageNum: number, showSpinner = false, query = debouncedSearch) {
    if (showSpinner) setLoading(true);
    if (pageNum > 1) setIsFetchingMore(true);
    try {
      const qParam = (query ? `&q=${encodeURIComponent(query)}` : "") + (groupId ? `&groupId=${groupId}` : "");
      const reqContact = meta.requires;
      const [leadsRes, convosRes] = await Promise.all([
        crmFetch(`/api/leads?agentId=${agentId}&page=${pageNum}&limit=25&requireContact=${reqContact}${qParam}`),
        crmFetch(`/api/conversations?agentId=${agentId}&channel=${channel}`),
      ]);
      const leadsData = await leadsRes.json();
      const convosData = await convosRes.json();

      const newLeads: Lead[] = leadsData.leads ?? [];
      const totalPages = leadsData.totalPages ?? 1;

      setHasMore(pageNum < totalPages);

      setLeads((prev) => {
        if (pageNum === 1 && !showSpinner && prev.length > 0 && !groupId) {
          const prevMap = new Map(prev.map(l => [l._id, l]));
          newLeads.forEach(l => prevMap.set(l._id, l));
          return Array.from(prevMap.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        }
        if (pageNum === 1) return newLeads;
        const existingIds = new Set(prev.map((l) => l._id));
        return [...prev, ...newLeads.filter((l) => !existingIds.has(l._id))];
      });

      const lastMsgMap: Record<string, InboxItem["lastMessage"]> = {};
      for (const convo of convosData ?? []) {
        const msgs = convo.messages ?? [];
        if (msgs.length > 0) lastMsgMap[convo.leadId] = msgs[msgs.length - 1];
      }
      setLastMessages(lastMsgMap);
    } catch {
      // silent - next poll will retry
    } finally {
      if (showSpinner) setLoading(false);
      if (pageNum > 1) setIsFetchingMore(false);
    }
  }

  useEffect(() => {
    setSelectedLead(null);
    setPage(1);
    loadInbox(1, true, debouncedSearch);

    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => loadInbox(1, false, debouncedSearch), POLL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel, agentId, debouncedSearch, groupId]);

  const items: InboxItem[] = useMemo(() => {
    return leads
      .map((lead) => ({ lead, lastMessage: lastMessages[lead._id] ?? null }))
      .sort((a, b) => {
        const ta = a.lastMessage ? new Date(a.lastMessage.timestamp).getTime() : 0;
        const tb = b.lastMessage ? new Date(b.lastMessage.timestamp).getTime() : 0;
        if (ta !== tb) return tb - ta;
        return new Date(b.lead.createdAt).getTime() - new Date(a.lead.createdAt).getTime();
      });
  }, [leads, lastMessages]);

  function handleLoadMore() {
    if (!loading && !isFetchingMore && hasMore) {
      const nextPage = page + 1;
      setPage(nextPage);
      loadInbox(nextPage, false, debouncedSearch);
    }
  }

  function togglePick(id: string) {
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function togglePickAll() {
    const ids = items.map(({ lead }) => lead._id);
    const all = ids.length > 0 && ids.every((id) => picked.has(id));
    setPicked(all ? new Set() : new Set(ids));
  }

  function requestSendPicked() {
    if (!agentId || run) return;
    const leadById = new Map(leads.map((l) => [l._id, l]));
    const ids = [...picked].filter((id) => leadById.has(id));
    if (!ids.length) return;
    // WhatsApp first-touch must use an approved Meta template — ask before sending.
    if (channel === "whatsapp") {
      setWaTemplateOpen(true);
      return;
    }
    void sendPicked();
  }

  async function sendPicked() {
    if (!agentId || run) return;
    const leadById = new Map(leads.map((l) => [l._id, l]));
    const ids = [...picked].filter((id) => leadById.has(id));
    if (!ids.length) return;

    stopRun.current = false;
    let done = 0;
    let failed = 0;
    setRun({ total: ids.length, done, failed, current: "" });

    const channelKey = channel === "email" || channel === "whatsapp" || channel === "sms" ? channel : undefined;

    for (const id of ids) {
      if (stopRun.current) break;
      const lead = leadById.get(id)!;
      setRun({ total: ids.length, done, failed, current: lead.fullName });
      try {
        const data = await startLeadOutreach(id, {
          senderName: activeAgent?.name || "our team",
          channel: channelKey,
          force: true,
        });
        if (data.sent || data.skipped) {
          done++;
          setPicked((p) => { const n = new Set(p); n.delete(id); return n; });
        } else {
          failed++;
          if (/unpublished|not set up|aren't ready|limit|configured/i.test(data.error || "")) {
            showToast(data.error || "Sending stopped.", "error");
            stopRun.current = true;
          }
        }
      } catch (err) {
        failed++;
        const msg = err instanceof ApiError ? err.message : "";
        if (/unpublished|not set up|aren't ready|limit|configured/i.test(msg)) {
          showToast(msg || "Sending stopped.", "error");
          stopRun.current = true;
        }
      }
      setRun((r) => (r ? { ...r, done, failed } : r));
      // Small gap so providers aren't hammered
      await new Promise((r) => setTimeout(r, 400));
    }

    setRun(null);
    loadInbox(1, false, debouncedSearch);
    showToast(
      `${done} sent${failed ? `, ${failed} failed` : ""}${stopRun.current ? " - stopped" : ""}`,
      failed && !done ? "error" : "success",
    );
  }

  const bulkFooter = (picked.size > 0 || run) ? (
    <div className="flex-shrink-0 border-t p-3 flex flex-col gap-2" style={{ borderColor: "var(--color-bg4)", background: "var(--color-bg2)" }}>
      {run ? (
        <>
          <div className="flex items-center justify-between text-[12px]">
            <span style={{ color: "var(--color-text2)" }}>
              Sending <b style={{ color: "var(--color-text)" }}>{Math.min(run.done + run.failed + 1, run.total)} of {run.total}</b>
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
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--color-bg4)" }}>
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${((run.done + run.failed) / run.total) * 100}%`, background: meta.color }}
            />
          </div>
          <span className="text-[10.5px]" style={{ color: "var(--color-text3)" }}>
            AI outreach on {channel} - one lead after another.
          </span>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-[12px] flex-1" style={{ color: "var(--color-text2)" }}>
            <b>{picked.size}</b> selected
          </span>
          <button
            type="button"
            onClick={() => setPicked(new Set())}
            title="Clear selection"
            className="flex p-1.5 rounded-md border-none cursor-pointer"
            style={{ background: "var(--color-bg3)", color: "var(--color-text3)" }}
          >
            <IconX size={13} />
          </button>
          <button
            type="button"
            onClick={requestSendPicked}
            className="flex items-center gap-1.5 text-[12.5px] font-bold px-3 py-1.5 rounded-lg border-none cursor-pointer text-white"
            style={{ background: meta.color }}
          >
            <IconSend size={14} /> {meta.sendLabel}
          </button>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div className="flex flex-1 min-h-0">
      <InboxLeadList
        items={items}
        channel={channel}
        selectedLeadId={selectedLead?._id ?? null}
        onSelect={setSelectedLead}
        search={search}
        onSearchChange={setSearch}
        loading={loading}
        isFetchingMore={isFetchingMore}
        hasMore={hasMore}
        onLoadMore={handleLoadMore}
        accentColor={meta.color}
        pickedIds={picked}
        onTogglePick={togglePick}
        onTogglePickAll={togglePickAll}
        footer={bulkFooter}
        headerActions={
          <>
            <GroupFilterSelect agentId={agentId} value={groupId} onChange={setGroupId} />
            {channel === "email" && (
              <button
                onClick={() => setComposeOpen(true)}
                className="flex items-center justify-center gap-1.5 w-full rounded-lg text-[12px] font-semibold py-2 border-none cursor-pointer"
                style={{ background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))", color: "#fff" }}
              >
                <IconPencilPlus size={14} /> Compose
              </button>
            )}
          </>
        }
      />

      <div className="flex-1 min-w-0">
        {selectedLead ? (
          <ChannelConversationThread
            key={selectedLead._id}
            lead={selectedLead}
            channel={channel}
            onSent={() => loadInbox(1, false, debouncedSearch)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center px-6">
            <span className="flex items-center justify-center mb-3" style={{ width: 56, height: 56, borderRadius: 16, background: `${meta.color}14` }}>
              <IconInbox size={24} style={{ color: meta.color }} />
            </span>
            <p className="text-[13px] font-medium" style={{ color: "var(--color-text2)" }}>Select a conversation</p>
            <p className="text-[11.5px] mt-1 max-w-[260px]" style={{ color: "var(--color-text3)" }}>
              Pick a lead on the left to chat, or select several and send in bulk.
            </p>
          </div>
        )}
      </div>

      {composeOpen && (
        <ComposeEmailModal
          leads={leads}
          agentId={agentId}
          onClose={() => setComposeOpen(false)}
          onSent={(lead) => { setComposeOpen(false); setSelectedLead(lead); loadInbox(1, false, debouncedSearch); }}
        />
      )}

      {waTemplateOpen && (
        <BulkWhatsAppTemplateModal
          agentId={agentId}
          leads={leads.filter((l) => picked.has(l._id))}
          onClose={() => setWaTemplateOpen(false)}
          onDone={() => {
            setWaTemplateOpen(false);
            setPicked(new Set());
            loadInbox(1, false, debouncedSearch);
          }}
        />
      )}
    </div>
  );
}
