"use client";
import { IconSearch } from "@tabler/icons-react";
import Avatar from "@/components/ui/Avatar";
import type { Channel, Lead, Message } from "@/store/types";

export interface InboxItem {
  lead: Lead;
  lastMessage: Message | null;
}

interface Props {
  items: InboxItem[];
  channel: Channel;
  selectedLeadId: string | null;
  onSelect: (lead: Lead) => void;
  search: string;
  onSearchChange: (v: string) => void;
  loading?: boolean;
  isFetchingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  accentColor: string;
  /** Bulk-select (same idea as Voice inbox call picking). */
  pickedIds?: Set<string>;
  onTogglePick?: (leadId: string) => void;
  onTogglePickAll?: () => void;
}

function previewText(msg: Message | null, channel: Channel): string {
  if (!msg) return channel === "email" ? "No emails yet" : "No messages yet";
  let text = msg.content;
  if (channel === "email") {
    const match = text.match(/^Subject:\s*(.*?)\n+([\s\S]*)$/i);
    if (match) text = match[2] || match[1];
  }
  text = text.replace(/\s+/g, " ").trim();
  const prefix = msg.role === "agent" ? "You: " : "";
  return prefix + (text.length > 64 ? text.slice(0, 64) + "…" : text);
}

export function formatTimestamp(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString([], { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" });
}

export default function InboxLeadList({
  items, channel, selectedLeadId, onSelect, search, onSearchChange, loading, isFetchingMore, hasMore, onLoadMore,
  headerActions, footer, accentColor, pickedIds, onTogglePick, onTogglePickAll,
}: Props) {
  const canPick = !!onTogglePick && !!pickedIds;
  const allPicked = canPick && items.length > 0 && items.every(({ lead }) => pickedIds!.has(lead._id));

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
    if (scrollHeight - scrollTop - clientHeight < 50) {
      onLoadMore?.();
    }
  }

  return (
    <div className="flex flex-col h-full" style={{ width: 300, borderRight: "1px solid var(--color-bg4)", background: "var(--color-bg2)" }}>
      <div className="p-3 flex flex-col gap-2 flex-shrink-0 border-b" style={{ borderColor: "var(--color-bg4)" }}>
        <div className="relative">
          <IconSearch size={14} className="absolute top-1/2 -translate-y-1/2 left-2.5" style={{ color: "var(--color-text3)" }} />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search leads..."
            className="w-full text-[12.5px] rounded-lg pl-8 pr-3 py-2 outline-none border"
            style={{ background: "var(--color-bg3)", borderColor: "var(--color-bg4)", color: "var(--color-text)" }}
          />
        </div>
        {headerActions}
        {canPick && items.length > 0 && (
          <button
            type="button"
            onClick={onTogglePickAll}
            className="self-start text-[11px] font-semibold px-2 py-1 rounded-md border-none cursor-pointer"
            style={{ background: "var(--color-bg3)", color: "var(--color-text3)" }}
          >
            {allPicked ? "Clear selection" : "Select all"}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto" onScroll={handleScroll}>
        {loading ? (
          <div className="flex items-center justify-center py-10 text-[12px]" style={{ color: "var(--color-text3)" }}>
            Loading…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-4 text-center gap-1">
            <p className="text-[12.5px] font-medium" style={{ color: "var(--color-text2)" }}>No leads found</p>
            <p className="text-[11px]" style={{ color: "var(--color-text3)" }}>
              {search ? "Try a different search." : `Leads with a valid ${channel === "email" ? "email address" : "phone number"} will show up here.`}
            </p>
          </div>
        ) : (
          <>
            {items.map(({ lead, lastMessage }) => {
              const isSelected = lead._id === selectedLeadId;
              const isPicked = canPick && pickedIds!.has(lead._id);
              return (
                <div
                  key={lead._id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(lead)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(lead); }}
                  className="flex items-start gap-2.5 w-full text-left px-4 py-3 border-none cursor-pointer transition-colors"
                  style={{
                    background: isSelected ? "var(--color-bg3)" : isPicked ? `${accentColor}12` : "transparent",
                    borderBottom: "1px solid var(--color-bg4)",
                  }}
                >
                  {canPick && (
                    <input
                      type="checkbox"
                      checked={isPicked}
                      onChange={() => onTogglePick!(lead._id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1.5 accent-[var(--color-primary)] cursor-pointer flex-shrink-0"
                      title="Select for bulk send"
                    />
                  )}
                  <Avatar name={lead.fullName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold truncate" style={{ color: isSelected ? accentColor : "var(--color-text)" }}>
                        {lead.fullName}
                      </span>
                      <span className="text-[10px] flex-shrink-0" style={{ color: "var(--color-text3)" }}>
                        {formatTimestamp(lastMessage?.timestamp)}
                      </span>
                    </div>
                    <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--color-text3)", fontStyle: lastMessage ? "normal" : "italic" }}>
                      {previewText(lastMessage, channel)}
                    </div>
                  </div>
                </div>
              );
            })}
            {isFetchingMore && (
              <div className="flex items-center justify-center py-4 text-[11px]" style={{ color: "var(--color-text3)" }}>
                Loading more...
              </div>
            )}
          </>
        )}
      </div>

      {footer}
    </div>
  );
}
