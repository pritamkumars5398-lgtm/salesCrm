"use client";
import { crmFetch } from "@/lib/api/client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import WorkspaceSwitcher from "@/components/workspace/WorkspaceSwitcher";
import {
  IconLayoutDashboard, IconUsers, IconListCheck, IconLayoutKanban,
  IconCalendar, IconActivity, IconSettings, IconClock,
  IconCreditCard, IconMail, IconBrandWhatsapp, IconPhone, IconMessage,
  IconShield, IconX, IconChevronRight,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { useIsMobile } from "@/hooks/useMediaQuery";
import type { Page } from "@/store/types";
import { PLANS, type PlanId } from "@/lib/plans";
import { SERVICE_COLORS } from "@/components/billing/CreditCalculator";
import { USAGE_CHANGED_EVENT } from "@/lib/topup-checkout";
import { isComingSoonChannel, COMING_SOON_LABEL } from "@/lib/constants/coming-soon";

const NAV_ITEMS: { id: Page; label: string; Icon: React.ElementType }[] = [
  { id: "dashboard", label: "Dashboard",  Icon: IconLayoutDashboard },
  { id: "leads",     label: "Leads",      Icon: IconUsers },
  { id: "sequence",  label: "Sequence",   Icon: IconListCheck },
  { id: "crm",       label: "CRM",        Icon: IconLayoutKanban },
  { id: "calendar",  label: "Calendar",   Icon: IconCalendar },
  { id: "activity",  label: "Activity",   Icon: IconActivity },
  { id: "crons",     label: "Schedules",  Icon: IconClock },
];

interface MiniUsage {
  planId: PlanId;
  creditsUsed: number;
  creditsTotal: number;
  creditsAvailable: number;
  monthlyGrant: number;
  monthlyLeft: number;
  purchasedCredits: number;
  breakdown: {
    calls: number;
    whatsapp: number;
    leads: number;
    email: number;
    assistant: number;
  };
}

const OUTREACH_CHANNELS = [
  { key: "email",    label: "Email",    Icon: IconMail,          color: "var(--color-email)",    bg: "var(--color-email-bg)",    enabledKey: "emailEnabled",    valueKey: "smtpFrom"      },
  { key: "whatsapp", label: "WhatsApp", Icon: IconBrandWhatsapp, color: "var(--color-whatsapp)", bg: "var(--color-whatsapp-bg)", enabledKey: "whatsappEnabled", valueKey: "waSessionId"   },
  { key: "sms",      label: "SMS",      Icon: IconMessage,       color: "var(--color-sms)",      bg: "var(--color-sms-bg)",      enabledKey: "smsEnabled",      valueKey: "smsFrom"       },
  { key: "voice",    label: "Voice",    Icon: IconPhone,         color: "var(--color-voice)",    bg: "var(--color-voice-bg)",    enabledKey: "voiceEnabled",    valueKey: "callerPhone"   },
] as const;

function SectionLabel({ children, collapsed }: { children: React.ReactNode; collapsed?: boolean }) {
  if (collapsed) {
    return <div style={{ height: 1, background: "var(--color-bg4)", margin: "8px 12px 4px", opacity: 0.45 }} />;
  }
  return (
    <p
      style={{
        fontSize: 9.5,
        fontWeight: 600,
        textTransform: "uppercase",
        letterSpacing: "0.1em",
        color: "var(--color-text4)",
        padding: "0 12px",
        marginTop: 12,
        marginBottom: 4,
      }}
    >
      {children}
    </p>
  );
}

function NavItem({
  id,
  label,
  Icon,
  active,
  badge,
  pulseBadge,
  onClick,
  collapsed,
}: {
  id: string;
  label: string;
  Icon: React.ElementType;
  active: boolean;
  badge?: React.ReactNode;
  pulseBadge?: boolean;
  onClick: () => void;
  collapsed?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`nav-item ${active ? "active" : ""}`}
      style={{
        marginBottom: 1,
        padding: collapsed ? "8px 0" : undefined,
        justifyContent: collapsed ? "center" : undefined,
        display: "flex",
        alignItems: "center",
        width: "100%",
      }}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
    >
      <Icon size={15} stroke={1.6} style={{ opacity: active ? 1 : 0.72, flexShrink: 0 }} />
      {!collapsed && (
        <>
          <span style={{ flex: 1, textAlign: "left" }}>{label}</span>
          {badge}
          {pulseBadge && (
            <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", width: 14, height: 14 }}>
              <span
                className="animate-ping"
                style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "var(--color-green)", opacity: 0.45 }}
              />
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--color-green)", display: "block", position: "relative" }} />
            </span>
          )}
        </>
      )}
    </button>
  );
}

function CountBadge({ count, color }: { count: number; color?: string }) {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 600,
        padding: "2px 7px",
        borderRadius: 999,
        background: color ? `color-mix(in srgb, ${color} 16%, transparent)` : "var(--color-bg3)",
        color: color ?? "var(--color-text3)",
        fontFamily: "var(--font-mono)",
        lineHeight: 1.4,
        letterSpacing: "-0.02em",
      }}
    >
      {count > 999 ? `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k` : count}
    </span>
  );
}

export default function Sidebar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeChannel = searchParams.get("channel");
  const {
    agents, activeAgent, setActiveAgent, currentPage, setPage,
    leads, cronJobs, setCronJobs, addAgent, updateAgent, showToast,
    userEmail, isSuperadmin, sidebarOpenMobile, setSidebarOpenMobile, sidebarCollapsed,
  } = useAppStore();

  const isMobile = useIsMobile();

  // On phones the sidebar is an overlay drawer - dismiss it once a destination is picked.
  function navigate(path: string) {
    router.push(path);
    if (isMobile) setSidebarOpenMobile(false);
  }

  const [miniUsage, setMiniUsage]     = useState<MiniUsage | null>(null);
  const [creditSummaryOpen, setCreditSummaryOpen] = useState(false);
  const [outreach, setOutreach]       = useState<Record<string, string>>({});
  // Customer-safe channel states (the settings API hides provider ids such as the WhatsApp session).
  const [channelStates, setChannelStates] = useState<Record<string, string>>({});
  const [agentStats, setAgentStats]   = useState<Record<string, { newCount: number; inOutreachCount: number; totalCount: number }>>({});
  const [liveInOutreach, setLiveInOutreach] = useState(0);

  // ── All existing data fetches preserved exactly ──────────────
  useEffect(() => {
    if (!activeAgent) return;
    const loadUsage = () => {
      crmFetch(`/api/usage?agentId=${activeAgent._id}`)
        .then((r) => r.json())
        .then((d) => {
          const w = d.wallet;
          const monthlyGrant = w ? w.monthlyGrant : (d.plan?.creditsPerMonth ?? 500);
          const purchasedCredits = w ? w.purchasedCredits : 0;
          const total = monthlyGrant + purchasedCredits;
          const used = w ? w.monthlyUsed : (d.usage?.creditsUsed ?? 0);
          const monthlyLeft = w ? w.monthlyLeft : Math.max(0, monthlyGrant - used);
          const available = w ? w.available : Math.max(0, total - used);
          const bd = w?.breakdown ?? { calls: 0, whatsapp: 0, leads: 0, email: 0, assistant: 0 };
          setMiniUsage({
            planId: d.planId,
            creditsUsed: used,
            creditsTotal: total,
            creditsAvailable: available,
            monthlyGrant,
            monthlyLeft,
            purchasedCredits,
            breakdown: {
              calls: bd.calls ?? 0,
              whatsapp: bd.whatsapp ?? 0,
              leads: bd.leads ?? 0,
              email: bd.email ?? 0,
              assistant: bd.assistant ?? 0,
            },
          });
        })
        .catch(() => {});
    };
    loadUsage();
    window.addEventListener(USAGE_CHANGED_EVENT, loadUsage);
    crmFetch(`/api/settings?agentId=${activeAgent._id}`)
      .then((r) => r.json())
      .then((d) => setOutreach(d))
      .catch(() => {});
    crmFetch(`/api/channels?agentId=${activeAgent._id}`)
      .then((r) => r.json())
      .then((d: { channels?: { key: string; state: string }[] }) =>
        setChannelStates(Object.fromEntries((d.channels ?? []).map((c) => [c.key, c.state]))))
      .catch(() => {});
    crmFetch(`/api/crons?agentId=${activeAgent._id}`)
      .then((r) => r.json())
      .then((d) => setCronJobs(d))
      .catch(() => {});
    crmFetch(`/api/dashboard?agentId=${activeAgent._id}`)
      .then((r) => r.json())
      .then((d) => setLiveInOutreach(d.stats?.inOutreach ?? 0))
      .catch(() => {});
    return () => window.removeEventListener(USAGE_CHANGED_EVENT, loadUsage);
  }, [activeAgent?._id]);

  useEffect(() => {
    if (!userEmail) return;
    crmFetch(`/api/agents/summary?userEmail=${encodeURIComponent(userEmail)}`)
      .then((r) => r.json())
      .then((rows: { agentId: string; newCount: number; inOutreachCount: number; totalCount: number }[]) => {
        const m: Record<string, { newCount: number; inOutreachCount: number; totalCount: number }> = {};
        rows.forEach((r) => { m[r.agentId] = r; });
        setAgentStats(m);
      })
      .catch(() => {});
  }, [userEmail, agents.length]);

  // ── Computed values (preserved exactly) ──────────────────────
  const enabledCronsCount = cronJobs.filter((j) => j.enabled).length;
  const inOutreachCount =
    currentPage === "leads"
      ? leads.filter((l) => l.status === "in_outreach").length
      : (liveInOutreach || (activeAgent ? (agentStats[activeAgent._id]?.inOutreachCount ?? 0) : 0));
  const totalLeadCount  = activeAgent ? activeAgent.leadCount : 0;
  const outreachPct     = totalLeadCount > 0 ? Math.round((inOutreachCount / totalLeadCount) * 100) : 0;
  const leadCount       = activeAgent ? activeAgent.leadCount : 0;
  const planColor       = miniUsage ? PLANS[miniUsage.planId].color : "var(--color-primary-light)";
  const usagePct        = miniUsage && miniUsage.creditsTotal > 0
    ? Math.min(100, Math.round((miniUsage.creditsUsed / miniUsage.creditsTotal) * 100))
    : 0;
  const nearLimit = miniUsage ? miniUsage.creditsAvailable <= miniUsage.creditsTotal * 0.2 : false;

  const collapsed = sidebarCollapsed && !isMobile;
  const sidebarWidth = collapsed ? 68 : 248;

  return (
    <>
      {/* Mobile backdrop overlay */}
      {isMobile && sidebarOpenMobile && (
        <div
          onClick={() => setSidebarOpenMobile(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            backdropFilter: "blur(3px)",
            zIndex: 90,
          }}
        />
      )}

      <aside
        style={{
          width: sidebarWidth,
          minWidth: isMobile ? 0 : sidebarWidth,
          height: "100vh",
          background: "var(--color-bg)",
          backdropFilter: isMobile ? "blur(16px)" : undefined,
          borderRight: "none",
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          overflow: "hidden",
          zIndex: 100,
          position: isMobile ? "fixed" : "relative",
          top: isMobile ? 0 : undefined,
          left: isMobile ? 0 : undefined,
          bottom: isMobile ? 0 : undefined,
          transform: isMobile ? (sidebarOpenMobile ? "translateX(0)" : "translateX(-100%)") : "none",
          transition: "width 0.2s ease, min-width 0.2s ease, transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
          padding: 0,
        }}
      >
      <div
        style={{
          padding: collapsed ? "0" : "0 14px",
          height: 52,
          borderBottom: "none",
          display: "flex",
          alignItems: "center",
          justifyContent: collapsed ? "center" : "space-between",
          flexShrink: 0,
        }}
      >
        {currentPage === "superadmin" ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: "var(--radius-md)",
              background: "linear-gradient(135deg, #ef4444, #f87171)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <span style={{ color: "#fff", fontSize: 13, fontWeight: 800 }}>SA</span>
          </div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: "var(--color-text)", margin: 0, lineHeight: 1.2 }}>Admin Portal</p>
              <p style={{ fontSize: 10, color: "var(--color-text4)", margin: 0, fontWeight: 500 }}>Superadmin</p>
            </div>
          )}
        </div>
        ) : (
          <WorkspaceSwitcher collapsed={collapsed} onNavigate={navigate} />
        )}

        {/* Close (mobile) */}
        <button
          onClick={() => setSidebarOpenMobile(false)}
          aria-label="Close sidebar"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--color-text3)",
            alignItems: "center",
            padding: 4,
            borderRadius: "var(--radius-sm)",
            transition: "background var(--transition-fast)",
          }}
          className="flex md:hidden"
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg3)")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "none")}
        >
          <IconX size={15} />
        </button>
      </div>

      {/* ── Scrollable Content ── */}
      <div style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "6px 8px 10px" }}>

        {currentPage === "superadmin" ? (
          <>
            <SectionLabel collapsed={collapsed}>Admin Portal</SectionLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <NavItem
                id="superadmin"
                label="Superadmin Portal"
                Icon={IconShield}
                active={true}
                onClick={() => navigate("/admin")}
                collapsed={collapsed}
              />
            </div>
            <SectionLabel collapsed={collapsed}>Client Access</SectionLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <NavItem
                id="dashboard"
                label="Switch to Agent CRM"
                Icon={IconLayoutDashboard}
                active={false}
                onClick={() => navigate(`/dashboard/${activeAgent?._id || "default"}`)}
                collapsed={collapsed}
              />
            </div>
          </>
        ) : (
          <>
            {activeAgent && !collapsed && (
              <div
                style={{
                  margin: "4px 4px 2px",
                  padding: "8px 10px",
                  borderRadius: 12,
                  background: "var(--color-bg2)",
                  border: "1px solid color-mix(in srgb, var(--color-bg4) 55%, transparent)",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
                  {activeAgent.status === "active" && (
                    <span
                      style={{
                        position: "absolute",
                        inset: -2,
                        borderRadius: "50%",
                        background: "var(--color-green)",
                        animation: "pulse-ring 1.8s ease-out infinite",
                        opacity: 0.35,
                      }}
                    />
                  )}
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      background: activeAgent.status === "active" ? "var(--color-green)" : "var(--color-text4)",
                      display: "block",
                      position: "relative",
                    }}
                  />
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 500, color: "var(--color-text2)", flex: 1, minWidth: 0, letterSpacing: "-0.01em" }}>
                  {inOutreachCount > 0
                    ? `${inOutreachCount} in outreach · ${outreachPct}%`
                    : `${activeAgent.leadCount || 0} leads`}
                </span>
              </div>
            )}

            {isSuperadmin && (
              <>
                <SectionLabel collapsed={collapsed}>Admin</SectionLabel>
                <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <NavItem
                    id="superadmin"
                    label="Superadmin panel"
                    Icon={IconShield}
                    active={(currentPage as string) === "superadmin"}
                    onClick={() => navigate("/admin")}
                    collapsed={collapsed}
                  />
                </div>
              </>
            )}

            <SectionLabel collapsed={collapsed}>Navigation</SectionLabel>
            <nav style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {NAV_ITEMS.map(({ id, label, Icon }) => (
                <NavItem
                  key={id}
                  id={id}
                  label={label}
                  Icon={Icon}
                  active={currentPage === id}
                  onClick={() => navigate(`/${id}/${activeAgent?._id || "default"}`)}
                  badge={
                    id === "leads" && leadCount > 0 ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        {inOutreachCount > 0 && (
                          <CountBadge count={inOutreachCount} color="var(--color-green)" />
                        )}
                        <CountBadge count={leadCount} />
                      </div>
                    ) : undefined
                  }
                  pulseBadge={id === "crons" && enabledCronsCount > 0}
                  collapsed={collapsed}
                />
              ))}
            </nav>

            <SectionLabel collapsed={collapsed}>Channels</SectionLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              {OUTREACH_CHANNELS.map(({ key, label, Icon, color, enabledKey, valueKey }) => {
                const soon    = isComingSoonChannel(key);
                const enabled = !soon && outreach[enabledKey] !== "false";
                const value   = soon ? COMING_SOON_LABEL : outreach[valueKey] || (channelStates[key === "voice" ? "calls" : key] === "active" ? "Active" : "");
                const isVoice = key === "voice";
                const isActive = isVoice
                  ? currentPage === "voice-inbox" || (currentPage === "inbox" && activeChannel === "call")
                  : currentPage === "inbox" && activeChannel === key;
                return (
                  <button
                    key={key}
                    disabled={soon}
                    onClick={() => {
                      const agentId = activeAgent?._id || "default";
                      if (isVoice) navigate(`/inbox/${agentId}?channel=call`);
                      else navigate(`/inbox/${agentId}?channel=${key}`);
                    }}
                    className={isActive ? "nav-item active" : "nav-item"}
                    style={{
                      justifyContent: collapsed ? "center" : undefined,
                      opacity: soon ? 0.5 : enabled ? 1 : 0.5,
                      cursor: soon ? "default" : "pointer",
                    }}
                    title={
                      collapsed
                        ? `${label}: ${soon ? COMING_SOON_LABEL : enabled && value ? value : enabled ? "Not configured" : "Disabled"}`
                        : undefined
                    }
                  >
                    <Icon size={15} stroke={1.6} style={{ color: enabled || soon ? color : "var(--color-text4)", opacity: enabled ? 0.95 : 0.7, flexShrink: 0 }} />
                    {!collapsed && (
                      <>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <p style={{ fontSize: 12.5, fontWeight: isActive ? 600 : 500, color: "inherit", margin: 0, lineHeight: 1.2, letterSpacing: "-0.01em" }}>
                            {label}
                          </p>
                          <p
                            style={{ fontSize: 10, color: "var(--color-text3)", margin: 0, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                            title={value}
                          >
                            {soon ? COMING_SOON_LABEL : enabled && value ? value : enabled ? "Not configured" : "Disabled"}
                          </p>
                        </div>
                        {!soon && (
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: "50%",
                              background: enabled ? "var(--color-green)" : "var(--color-bg5)",
                              flexShrink: 0,
                              boxShadow: enabled ? "0 0 0 3px color-mix(in srgb, var(--color-green) 18%, transparent)" : "none",
                            }}
                          />
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            <SectionLabel collapsed={collapsed}>Config</SectionLabel>
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
              <NavItem
                id="settings"
                label="Settings"
                Icon={IconSettings}
                active={currentPage === "settings"}
                onClick={() => navigate(`/settings/${activeAgent?._id || "default"}`)}
                collapsed={collapsed}
              />
              <NavItem
                id="plans"
                label="Plans"
                Icon={IconCreditCard}
                active={currentPage === "plans"}
                onClick={() => navigate(`/plans/${activeAgent?._id || "default"}`)}
                badge={
                  miniUsage ? (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        padding: "2px 7px",
                        borderRadius: 999,
                        background: nearLimit ? "var(--color-red-bg)" : "var(--color-bg3)",
                        color: nearLimit ? "var(--color-red)" : "var(--color-text3)",
                        letterSpacing: "-0.01em",
                      }}
                    >
                      {PLANS[miniUsage.planId].name}
                    </span>
                  ) : undefined
                }
                collapsed={collapsed}
              />
            </div>

          </>
        )}
      </div>

      {miniUsage && !collapsed && (() => {
        const total = Math.max(1, miniUsage.creditsTotal);
        const segs = [
          { label: "Calls", cr: miniUsage.breakdown.calls, color: SERVICE_COLORS.calls },
          { label: "WhatsApp", cr: miniUsage.breakdown.whatsapp, color: SERVICE_COLORS.whatsapp },
          { label: "Leads", cr: miniUsage.breakdown.leads, color: SERVICE_COLORS.leads },
          { label: "Email", cr: miniUsage.breakdown.email, color: SERVICE_COLORS.email },
          { label: "Assistant", cr: miniUsage.breakdown.assistant, color: SERVICE_COLORS.assistant },
        ];
        const sumSegs = segs.reduce((a, s) => a + s.cr, 0);
        return (
          <div
            onMouseEnter={() => setCreditSummaryOpen(true)}
            onMouseLeave={() => setCreditSummaryOpen(false)}
            style={{
              position: "relative",
              padding: "10px 12px 12px",
              borderTop: "1px solid color-mix(in srgb, var(--color-bg4) 45%, transparent)",
              flexShrink: 0,
            }}
          >
            {creditSummaryOpen && (
              <div
                style={{
                  position: "absolute",
                  bottom: "calc(100% + 6px)",
                  left: 10,
                  right: 10,
                  zIndex: 60,
                  borderRadius: 12,
                  padding: "12px",
                  background: "var(--color-bg2)",
                  border: "1px solid var(--color-bg4)",
                  boxShadow: "0 12px 28px rgba(0,0,0,0.22)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--color-text3)" }}>
                    Credit Summary
                  </span>
                  <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--color-primary)" }}>
                    {miniUsage.creditsAvailable.toLocaleString("en-IN")} left
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 10 }}>
                  {segs.map((s) => (
                    <div key={s.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--color-text2)" }}>
                        <span style={{ width: 7, height: 7, borderRadius: "50%", background: s.color }} />
                        {s.label}
                      </span>
                      <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: "var(--color-text)" }}>
                        {s.cr.toLocaleString("en-IN")} CRD
                      </span>
                    </div>
                  ))}
                  {miniUsage.purchasedCredits > 0 && (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, paddingTop: 4, marginTop: 2, borderTop: "1px dashed var(--color-bg4)", color: "var(--color-text3)" }}>
                      <span>Base + Top-up</span>
                      <span style={{ fontFamily: "var(--font-mono)" }}>
                        {miniUsage.monthlyLeft.toLocaleString("en-IN")} + {miniUsage.purchasedCredits.toLocaleString("en-IN")} CRD
                      </span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/plans/${activeAgent?._id || "default"}`)}
                  style={{
                    width: "100%",
                    padding: "6px 8px",
                    borderRadius: 8,
                    border: "1px solid var(--color-bg4)",
                    background: "var(--color-bg3)",
                    color: "var(--color-text)",
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Plans &amp; Calculator →
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setCreditSummaryOpen((v) => !v)}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                padding: 0,
                cursor: "pointer",
                textAlign: "left",
              }}
              title="Click or hover for credit breakdown"
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <span style={{ fontSize: 10.5, fontWeight: 600, color: "var(--color-text3)", letterSpacing: "0.02em" }}>
                  Credits
                </span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: nearLimit ? "var(--color-red)" : "var(--color-text2)",
                    fontFamily: "var(--font-mono)",
                    letterSpacing: "-0.02em",
                  }}
                >
                  {miniUsage.creditsUsed.toLocaleString("en-IN")}/{miniUsage.creditsTotal.toLocaleString("en-IN")}
                </span>
              </div>
              <div style={{ height: 4, borderRadius: 99, background: "var(--color-bg3)", overflow: "hidden", display: "flex" }}>
                {sumSegs > 0 ? (
                  segs.map((s) => {
                    const pct = (s.cr / total) * 100;
                    if (pct <= 0) return null;
                    return (
                      <div
                        key={s.label}
                        style={{
                          height: "100%",
                          width: `${Math.min(100, pct)}%`,
                          background: s.color,
                          transition: "width 0.4s ease",
                        }}
                      />
                    );
                  })
                ) : (
                  <div
                    style={{
                      height: "100%",
                      width: `${usagePct}%`,
                      borderRadius: 99,
                      background: nearLimit ? "var(--color-red)" : planColor,
                      transition: "width 0.4s ease",
                    }}
                  />
                )}
              </div>
            </button>
            {nearLimit && (
              <button
                onClick={() => navigate(`/plans/${activeAgent?._id || "default"}`)}
                style={{
                  width: "100%",
                  marginTop: 8,
                  padding: "6px 0",
                  borderRadius: 10,
                  background: "var(--color-red-bg)",
                  color: "var(--color-red)",
                  fontSize: 11.5,
                  fontWeight: 600,
                  border: "none",
                  cursor: "pointer",
                  letterSpacing: "-0.01em",
                }}
              >
                Buy credits / Upgrade
              </button>
            )}
          </div>
        );
      })()}
    </aside>
    </>
  );
}
