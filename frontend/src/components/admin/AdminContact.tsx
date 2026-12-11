"use client";
import { crmFetch } from "@/lib/api/client";
import { useCallback, useEffect, useState } from "react";
import { IconLoader2, IconMail, IconPhone, IconBuilding } from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { PageHeader, Stat, Card, fmtDate } from "./ui";

type Status = "new" | "read" | "done";

interface Msg {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  subject: string;
  message: string;
  status: Status;
  source: string;
  createdAt: string;
}

const STATUS_STYLE: Record<Status, { label: string; color: string }> = {
  new: { label: "New", color: "#f59e0b" },
  read: { label: "Read", color: "#64748b" },
  done: { label: "Done", color: "#10b981" },
};

export default function AdminContact() {
  const { showToast } = useAppStore();
  const [rows, setRows] = useState<Msg[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const [selected, setSelected] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const q = filter === "all" ? "" : `?status=${filter}`;
    const res = await crmFetch(`/api/admin/contact${q}`);
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Couldn't load");
    setRows(d.messages ?? []);
    setUnread(d.unread ?? 0);
  }, [filter]);

  useEffect(() => {
    load().catch((err) => {
      showToast(err instanceof Error ? err.message : "Couldn't load messages", "error");
      setRows([]);
    });
  }, [load, showToast]);

  async function setStatus(id: string, status: Status) {
    setBusy(true);
    try {
      const res = await crmFetch("/api/admin/contact", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't update");
      setRows((prev) => (prev ? prev.map((m) => (m.id === id ? { ...m, status } : m)) : prev));
      setSelected((s) => (s?.id === id ? { ...s, status } : s));
      if (status !== "new") setUnread((n) => Math.max(0, n - 1));
      showToast("Updated", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't update", "error");
    } finally {
      setBusy(false);
    }
  }

  function open(m: Msg) {
    setSelected(m);
    if (m.status === "new") void setStatus(m.id, "read");
  }

  const list = rows ?? [];

  return (
    <>
      <PageHeader title="Contact Us" sub="Landing Contact Us + Request access — email alerts go to superadmins" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Unread" value={unread} color="#f59e0b" />
        <Stat label="Showing" value={rows == null ? "…" : list.length} />
      </div>

      <div className="flex gap-2 flex-wrap">
        {(["all", "new", "read", "done"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border-none cursor-pointer"
            style={{
              background: filter === f ? "rgba(245,158,11,0.15)" : "var(--color-bg3)",
              color: filter === f ? "#f59e0b" : "var(--color-text2)",
            }}
          >
            {f === "all" ? "All" : STATUS_STYLE[f].label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card title="Inbox" sub={`${list.length} message${list.length === 1 ? "" : "s"}`}>
          {rows == null ? (
            <div className="flex items-center gap-2 text-text3 text-[13px]">
              <IconLoader2 size={16} className="animate-spin" /> Loading…
            </div>
          ) : list.length === 0 ? (
            <p className="text-[13px] text-text3 m-0">No messages yet.</p>
          ) : (
            <div className="flex flex-col divide-y divide-bg4 -mx-1">
              {list.map((m) => {
                const st = STATUS_STYLE[m.status];
                const active = selected?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => open(m)}
                    className="text-left px-2 py-3 bg-transparent border-none cursor-pointer rounded-lg"
                    style={{ background: active ? "rgba(245,158,11,0.08)" : "transparent" }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[13px] font-semibold text-text truncate">{m.name}</span>
                      <span className="text-[11px] font-bold shrink-0" style={{ color: st.color }}>
                        {st.label}
                      </span>
                    </div>
                    <p className="text-[12px] text-text2 m-0 truncate">{m.subject}</p>
                    <p className="text-[11.5px] text-text3 m-0 mt-0.5">
                      {fmtDate(m.createdAt)}
                      {m.source === "request-access" ? " · Request access" : m.source && m.source !== "landing" ? ` · ${m.source}` : ""}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <div className="lg:col-span-4">
          <Card title={selected ? selected.subject : "Message"} sub={selected ? selected.email : "Select a message"}>
            {!selected ? (
              <p className="text-[13px] text-text3 m-0">Pick a message from the inbox.</p>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-3 text-[13px] text-text2">
                  <span className="inline-flex items-center gap-1.5">
                    <IconMail size={14} /> {selected.email}
                  </span>
                  {selected.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <IconPhone size={14} /> {selected.phone}
                    </span>
                  )}
                  {selected.company && (
                    <span className="inline-flex items-center gap-1.5">
                      <IconBuilding size={14} /> {selected.company}
                    </span>
                  )}
                </div>
                <p className="text-[14px] text-text m-0 whitespace-pre-wrap leading-relaxed">{selected.message}</p>
                <div className="flex gap-2 flex-wrap">
                  <a
                    href={`mailto:${selected.email}?subject=Re: ${encodeURIComponent(selected.subject)}`}
                    className="px-3 py-2 rounded-lg text-[12.5px] font-semibold no-underline"
                    style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}
                  >
                    Reply by email
                  </a>
                  {selected.status !== "done" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setStatus(selected.id, "done")}
                      className="px-3 py-2 rounded-lg text-[12.5px] font-semibold border-none cursor-pointer"
                      style={{ background: "rgba(16,185,129,0.15)", color: "#10b981" }}
                    >
                      Mark done
                    </button>
                  )}
                  {selected.status === "done" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setStatus(selected.id, "read")}
                      className="px-3 py-2 rounded-lg text-[12.5px] font-semibold border-none cursor-pointer bg-bg3 text-text2"
                    >
                      Reopen
                    </button>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
