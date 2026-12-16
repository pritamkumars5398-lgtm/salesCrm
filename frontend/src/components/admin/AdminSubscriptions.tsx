"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { IconSearch } from "@tabler/icons-react";
import { PLANS, type PlanId } from "@/lib/plans";
import { PageHeader, PlanPill, StatusPill, Stat, fmtDate, inr, type ClientStatus } from "./ui";

interface LastPayment {
  planId: PlanId;
  amountINR: number;
  paidAt: string;
  periodEnd?: string | null;
  fake: boolean;
}

interface SubscriptionRow {
  id: string;
  client: string;
  owner: { name: string; email: string };
  plan: PlanId;
  purchasedPlan: PlanId;
  status: ClientStatus;
  expiresAt: string | null;
  daysLeft: number | null;
  priceINR: number;
  workspaces: number;
  members: number;
  createdAt: string;
  payments: number;
  revenueINR: number;
  lastPayment: LastPayment | null;
}

interface Summary {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  free: number;
  mrrINR: number;
}

const FILTERS: { id: "all" | ClientStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "expiring", label: "Ends soon" },
  { id: "expired", label: "Expired" },
  { id: "free", label: "Free" },
];

export default function AdminSubscriptions() {
  const router = useRouter();
  const [rows, setRows] = useState<SubscriptionRow[] | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | ClientStatus>("all");
  const [planFilter, setPlanFilter] = useState<"all" | PlanId>("all");

  useEffect(() => {
    crmFetch("/api/admin/subscriptions")
      .then((r) => r.json())
      .then((d) => {
        setRows(d.subscriptions ?? []);
        setSummary(d.summary ?? null);
      })
      .catch(() => {
        setRows([]);
        setSummary(null);
      });
  }, []);

  const shown = useMemo(
    () =>
      (rows ?? []).filter(
        (s) =>
          (filter === "all" || s.status === filter) &&
          (planFilter === "all" || s.purchasedPlan === planFilter) &&
          (!q || `${s.client} ${s.owner.email} ${s.owner.name}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [rows, q, filter, planFilter],
  );

  return (
    <>
      <PageHeader
        title="Subscriptions"
        sub={summary ? `${summary.total} organizations · ${inr(summary.mrrINR)} monthly from active plans` : "Loading…"}
      />

      {summary && (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
          <Stat label="Active" value={summary.active} color="#10b981" />
          <Stat label="Ends soon" value={summary.expiring} color="#f59e0b" />
          <Stat label="Expired" value={summary.expired} color="#ef4444" />
          <Stat label="Free" value={summary.free} color="#94a3b8" />
          <Stat label="MRR" value={inr(summary.mrrINR)} sub="Active + ending soon" color="#f59e0b" />
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <IconSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-text3" />
          <input
            className="form-input text-[13px] w-full"
            style={{ paddingLeft: 32 }}
            placeholder="Search client or email…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className="px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border cursor-pointer"
            style={{
              background: filter === f.id ? "rgba(245,158,11,0.12)" : "transparent",
              borderColor: filter === f.id ? "rgba(245,158,11,0.4)" : "var(--color-bg4)",
              color: filter === f.id ? "#f59e0b" : "var(--color-text2)",
            }}
          >
            {f.label}
            {rows
              ? ` ${f.id === "all" ? rows.length : rows.filter((c) => c.status === f.id).length}`
              : ""}
          </button>
        ))}
        <select
          className="form-input text-[12.5px] font-semibold"
          style={{ width: "auto", minWidth: 120 }}
          value={planFilter}
          onChange={(e) => setPlanFilter(e.target.value as "all" | PlanId)}
        >
          <option value="all">All plans</option>
          {(Object.keys(PLANS) as PlanId[]).map((id) => (
            <option key={id} value={id}>
              {PLANS[id].name}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl border border-bg4 bg-bg2 overflow-x-auto">
        <table className="w-full text-[13px]" style={{ minWidth: 1080 }}>
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-text3 border-b border-bg4">
              {["Client", "Plan", "Status", "Price", "Ends", "Days left", "Last payment", "Paid total", "Team"].map(
                (h) => (
                  <th key={h} className="px-4 py-3 font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows === null && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-text3">
                  Loading…
                </td>
              </tr>
            )}
            {rows && shown.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-text3">
                  No subscriptions match.
                </td>
              </tr>
            )}
            {shown.map((s) => (
              <tr
                key={s.id}
                onClick={() => router.push(`/admin/clients/${s.id}`)}
                className="border-b border-bg4 cursor-pointer hover:bg-bg3"
              >
                <td className="px-4 py-3">
                  <p className="font-semibold text-text m-0">{s.client}</p>
                  <p className="text-[12px] text-text3 m-0">{s.owner.email || s.owner.name || "—"}</p>
                </td>
                <td className="px-4 py-3">
                  <PlanPill plan={s.purchasedPlan} />
                  {s.plan !== s.purchasedPlan && (
                    <p className="text-[11px] text-text3 m-0 mt-0.5">Effective: {PLANS[s.plan]?.name ?? s.plan}</p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusPill status={s.status} />
                </td>
                <td className="px-4 py-3 text-text2 whitespace-nowrap">
                  {s.priceINR > 0 ? `${inr(s.priceINR)}/mo` : "—"}
                </td>
                <td className="px-4 py-3 text-text2 whitespace-nowrap">
                  {s.purchasedPlan === "free" ? "—" : s.expiresAt ? fmtDate(s.expiresAt) : "No end"}
                </td>
                <td className="px-4 py-3 text-text2 whitespace-nowrap">
                  {s.daysLeft == null ? "—" : s.daysLeft === 0 ? "Today" : `${s.daysLeft}d`}
                </td>
                <td className="px-4 py-3 text-text2">
                  {s.lastPayment ? (
                    <div>
                      <p className="m-0 font-semibold text-text">
                        {inr(s.lastPayment.amountINR)}
                        {s.lastPayment.fake ? (
                          <span className="text-[11px] font-semibold ml-1" style={{ color: "#f59e0b" }}>
                            fake
                          </span>
                        ) : null}
                      </p>
                      <p className="text-[11.5px] text-text3 m-0">{fmtDate(s.lastPayment.paidAt)}</p>
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-text2 whitespace-nowrap">
                  {s.payments > 0 ? (
                    <>
                      {inr(s.revenueINR)}
                      <span className="text-text3 text-[11.5px]"> · {s.payments}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3 text-text2 whitespace-nowrap">
                  {s.workspaces} ws · {s.members} people
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
