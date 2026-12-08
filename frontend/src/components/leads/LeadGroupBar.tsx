"use client";
import { useEffect, useRef, useState } from "react";
import { IconAlertTriangle, IconSettings, IconSearch, IconChevronDown, IconUsersGroup } from "@tabler/icons-react";
import type { LeadGroup } from "@/lib/api/workspace.api";

interface Props {
  groups: LeadGroup[];
  activeGroupId: string;
  onSelect: (groupId: string) => void;
  onManage: () => void;
}

/** Compact group picker on the right - opens as a dropdown instead of a chip row. */
export default function LeadGroupBar({ groups, activeGroupId, onSelect, onManage }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  if (groups.length === 0) {
    return (
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          onClick={onManage}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-text3 hover:text-text2 hover:bg-bg3"
          style={{ border: "none", background: "transparent", cursor: "pointer" }}
        >
          <IconSettings size={13} /> Set up groups
        </button>
      </div>
    );
  }

  const active = groups.find((g) => g._id === activeGroupId);
  const label = active ? active.name : "All groups";
  const count = active ? active.memberCount : groups.reduce((n, g) => n + (g.memberCount || 0), 0);

  return (
    <div ref={rootRef} style={{ display: "flex", justifyContent: "flex-end", position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors"
        style={{
          border: "1px solid color-mix(in srgb, var(--color-bg4) 70%, transparent)",
          background: open ? "var(--color-primary-subtle)" : "var(--color-bg2)",
          color: open ? "var(--color-primary-dark)" : "var(--color-text2)",
          cursor: "pointer",
          height: 30,
        }}
        title="Filter by group"
      >
        {active ? (
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: active.color, flexShrink: 0 }} />
        ) : (
          <IconUsersGroup size={13} />
        )}
        <span className="max-w-[160px] truncate">{label}</span>
        <span className="font-mono text-[10.5px] opacity-70">{count}</span>
        <IconChevronDown size={13} style={{ opacity: 0.7 }} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-[calc(100%+6px)] z-50 flex min-w-[220px] max-w-[300px] flex-col overflow-hidden rounded-xl shadow-lg"
          style={{
            background: "var(--color-bg2)",
            border: "1px solid color-mix(in srgb, var(--color-bg4) 70%, transparent)",
          }}
        >
          <div className="max-h-[280px] overflow-y-auto p-1.5">
            <button
              type="button"
              onClick={() => { onSelect("all"); setOpen(false); }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors"
              style={{
                border: "none",
                cursor: "pointer",
                background: activeGroupId === "all" ? "var(--color-primary-subtle)" : "transparent",
                color: activeGroupId === "all" ? "var(--color-primary-dark)" : "var(--color-text2)",
                fontWeight: activeGroupId === "all" ? 600 : 500,
              }}
            >
              <IconUsersGroup size={14} />
              <span className="flex-1">All groups</span>
            </button>

            {groups.map((g) => {
              const isActive = activeGroupId === g._id;
              return (
                <button
                  key={g._id}
                  type="button"
                  onClick={() => { onSelect(g._id); setOpen(false); }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors"
                  style={{
                    border: "none",
                    cursor: "pointer",
                    background: isActive ? "var(--color-primary-subtle)" : "transparent",
                    color: isActive ? "var(--color-primary-dark)" : "var(--color-text2)",
                    fontWeight: isActive ? 600 : 500,
                  }}
                  title={g.problems[0] ?? (g.kind === "smart" ? "Smart group - updates itself from its rules" : "Manual group")}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: g.color, flexShrink: 0 }} />
                  <span className="min-w-0 flex-1 truncate">{g.name}</span>
                  <span className="font-mono text-[11px] opacity-70">{g.memberCount}</span>
                  {g.problems.length > 0 && <IconAlertTriangle size={12} className="text-red-500" />}
                </button>
              );
            })}
          </div>

          <div
            className="flex flex-col gap-0.5 border-t p-1.5"
            style={{ borderColor: "color-mix(in srgb, var(--color-bg4) 70%, transparent)" }}
          >
            {(!active || active.kind === "manual") && (
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent("crm:find-leads-for-group", { detail: { groupId: active?._id } }));
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-text2 hover:bg-bg3"
                style={{ border: "none", background: "transparent", cursor: "pointer" }}
              >
                <IconSearch size={14} />
                {active ? "Find leads for this group" : "Find leads"}
              </button>
            )}
            <button
              type="button"
              onClick={() => { onManage(); setOpen(false); }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-text2 hover:bg-bg3"
              style={{ border: "none", background: "transparent", cursor: "pointer" }}
            >
              <IconSettings size={14} />
              Manage groups
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
