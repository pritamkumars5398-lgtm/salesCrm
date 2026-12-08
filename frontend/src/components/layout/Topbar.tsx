"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  IconPlus, IconRefresh, IconMenu2, IconChevronDown, IconAlertTriangle, IconSparkles, IconShield,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";
import { useIsMobile } from "@/hooks/useMediaQuery";
import ThemeToggle from "@/components/ui/ThemeToggle";
import { avatarColor, getInitials } from "@/lib/utils/avatar";
import { PAGE_TITLES } from "@/lib/constants/pages";
import { publishAgent, updateAgentStatus } from "@/lib/api/agents.api";
import { getActiveCampaigns } from "@/lib/api/campaigns.api";
import { ApiError, crmFetch } from "@/lib/api/client";
import CampaignProgress from "@/components/ui/CampaignProgress";

interface Props {
  onAddLead: () => void;
  onSyncApify: () => void;
  syncing?: boolean;
}

export default function Topbar({ onAddLead, onSyncApify, syncing }: Props) {
  const router = useRouter();
  const {
    currentPage, activeAgent, userName,
    sidebarOpenMobile, setSidebarOpenMobile,
    sidebarCollapsed, setSidebarCollapsed,
    updateAgent, showToast, cronJobs, setCronJobs, setActiveCampaign,
    assistantOpen, setAssistantOpen, isSuperadmin,
  } = useAppStore();

  const isMobile = useIsMobile();
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [publishIssues, setPublishIssues] = useState<string[]>([]);
  const [isSyncLocked, setIsSyncLocked] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // ── Click-outside to close status menu (preserved exactly) ───
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setStatusMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ── Resume campaign progress (preserved exactly) ─────────────
  useEffect(() => {
    if (!activeAgent) return;
    let cancelled = false;
    getActiveCampaigns(activeAgent._id)
      .then((campaigns) => {
        if (!cancelled && campaigns.length > 0) setActiveCampaign(campaigns[0]);
      })
      .catch(() => { /* no campaign to resume */ });

    // Check Sync Limit
    crmFetch(`/api/usage?agentId=${activeAgent._id}`)
      .then(r => r.json())
      .then(d => {
        if (!cancelled) {
          const { plan, usage } = d;
          if (plan.limits.leadsPerMonth !== -1 && usage.leadsScraped >= plan.limits.leadsPerMonth) {
            setIsSyncLocked(true);
          } else {
            setIsSyncLocked(false);
          }
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [activeAgent?._id, syncing]); // recheck after sync finishes

  // ── Business logic handlers (preserved exactly) ──────────────
  async function handlePublish() {
    if (!activeAgent || updatingStatus) return;
    setUpdatingStatus(true);
    setPublishIssues([]);
    try {
      const res = await publishAgent(activeAgent._id);
      updateAgent(activeAgent._id, { status: "active" });
      // Publish only re-arms schedules Unpublish paused; ones the user turned off stay off.
      crmFetch(`/api/crons?agentId=${activeAgent._id}`).then((r) => (r.ok ? r.json() : null)).then((jobs) => { if (jobs) setCronJobs(jobs); }).catch(() => {});
      setStatusMenuOpen(false);
      if (res.schedules && res.schedules > 0) {
        showToast(`Agent published — ${res.schedules} schedule${res.schedules !== 1 ? "s" : ""} armed. Outreach runs at the scheduled times.`, "success");
      } else {
        showToast("Agent published successfully!", "success");
      }
      (res.warnings ?? []).forEach((w) => showToast(w, "error"));
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) {
        const payload = err.payload as { issues?: string[] };
        setPublishIssues(payload.issues ?? ["Configuration is incomplete."]);
        showToast("Fix the configuration issues below before publishing.", "error");
      } else {
        showToast(err instanceof Error ? err.message : "Error publishing agent.", "error");
      }
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleUnpublish() {
    if (!activeAgent || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      await updateAgentStatus(activeAgent._id, "inactive");
      updateAgent(activeAgent._id, { status: "inactive" });
      setCronJobs(cronJobs.map((c) => ({ ...c, enabled: false })));
      showToast("Agent unpublished/paused.", "success");
      setStatusMenuOpen(false);
      setPublishIssues([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error updating agent status.", "error");
    } finally {
      setUpdatingStatus(false);
    }
  }

  const initials = getInitials(userName || "U");
  const bgColor = avatarColor(userName || "U");
  const isPublished = activeAgent?.status === "active";
  const canPublish = activeAgent?.role !== "member";
  const pageTitle = PAGE_TITLES[currentPage] ?? currentPage;

  return (
    <header
      className="sticky top-0 z-20 flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-bg4 bg-bg2/95 px-3 backdrop-blur-md sm:px-5"
    >
      {/* ── Left: Hamburger + Title ── */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        {/* Hamburger menu button */}
        <button
          onClick={() => isMobile ? setSidebarOpenMobile(true) : setSidebarCollapsed(!sidebarCollapsed)}
          aria-label="Toggle sidebar"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--color-text3)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 6,
            borderRadius: "var(--radius-md)",
            transition: "background var(--transition-fast)",
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg3)")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = "none")}
        >
          <IconMenu2 size={18} />
        </button>

        {/* Page breadcrumb */}
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="truncate text-[14px] font-semibold text-text"
            style={{ letterSpacing: "-0.01em" }}
          >
            {pageTitle}
          </span>
          {/* {activeAgent && (
            <>
              <span style={{ fontSize: 14, color: "var(--color-bg5)", fontWeight: 300 }}>/</span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: "var(--color-text3)",
                  fontFamily: "var(--font-mono)",
                  maxWidth: 120,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {activeAgent.name}
              </span>
            </>
          )} */}
        </div>
      </div>

      {/* ── Right: Actions ── */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Campaign progress widget — too wide for phones */}
        <div className="hidden md:flex">
          <CampaignProgress />
        </div>

        {/* Agent status pill + dropdown */}
        {activeAgent && (
          <div ref={menuRef} style={{ position: "relative" }}>
            <button
              onClick={() => setStatusMenuOpen(!statusMenuOpen)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                borderRadius: "var(--radius-full)",
                border: `1px solid ${isPublished ? "rgba(16,185,129,0.25)" : "rgba(148,163,184,0.3)"}`,
                background: isPublished ? "var(--color-green-bg)" : "var(--color-bg3)",
                color: isPublished ? "var(--color-green)" : "var(--color-text3)",
                fontSize: 10.5,
                fontWeight: 500,
                letterSpacing: "0.01em",
                cursor: "pointer",
                transition: "all var(--transition-fast)",
                userSelect: "none",
              }}
            >
              {/* Animated live dot when published */}
              <span style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                {isPublished && (
                  <span
                    style={{
                      position: "absolute",
                      width: "100%",
                      height: "100%",
                      borderRadius: "50%",
                      background: "var(--color-green)",
                      animation: "pulse-ring 1.4s ease-out infinite",
                    }}
                  />
                )}
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: isPublished ? "var(--color-green)" : "var(--color-text4)",
                    display: "block",
                    position: "relative",
                  }}
                />
              </span>
              {isPublished ? "Published" : "Draft"}
              <IconChevronDown
                size={11}
                stroke={1.75}
                style={{
                  transition: "transform 200ms ease",
                  transform: statusMenuOpen ? "rotate(180deg)" : "rotate(0deg)",
                }}
              />
            </button>

            {/* Dropdown */}
            {statusMenuOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 8px)",
                  width: "min(272px, calc(100vw - 24px))",
                  borderRadius: "var(--radius-xl)",
                  background: "var(--color-bg2)",
                  border: "1px solid var(--color-bg4)",
                  boxShadow: "var(--shadow-xl)",
                  padding: 8,
                  zIndex: 50,
                  animation: "slideDown 200ms ease both",
                }}
              >
                {/* Description */}
                <div style={{ padding: "8px 10px 6px" }}>
                  <p style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-text4)", margin: "0 0 4px" }}>
                    Agent Visibility
                  </p>
                  <p style={{ fontSize: 12.5, color: "var(--color-text2)", margin: 0, lineHeight: 1.5 }}>
                    {isPublished
                      ? (cronJobs.some((c) => c.enabled)
                        ? "Published — your schedules run automatically and the AI replies to leads by itself."
                        : "Published — the AI replies to leads by itself. No schedule is on, so it won't contact new leads on its own; add one in Schedules.")
                      : "Draft — nothing runs automatically (no schedules, no AI auto-replies). Manual actions still work."}
                  </p>
                </div>

                {/* Issues */}
                {publishIssues.length > 0 && (
                  <div
                    style={{
                      margin: "6px 4px",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-lg)",
                      background: "var(--color-red-bg)",
                      border: "1px solid rgba(239,68,68,0.2)",
                    }}
                  >
                    <p style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--color-red)", margin: "0 0 5px", display: "flex", alignItems: "center", gap: 5 }}>
                      <IconAlertTriangle size={12} /> Fix before publishing
                    </p>
                    <ul style={{ margin: 0, paddingLeft: 14 }}>
                      {publishIssues.map((issue, i) => (
                        <li key={i} style={{ fontSize: 12, color: "var(--color-red)", lineHeight: 1.6 }}>{issue}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {!canPublish && (
                  <p style={{ fontSize: 11.5, color: "var(--color-text3)", margin: "4px 10px 6px", lineHeight: 1.5 }}>
                    Only admins can publish or unpublish this workspace.
                  </p>
                )}

                {canPublish && <div style={{ height: 1, background: "var(--color-bg3)", margin: "6px 0" }} />}

                {/* Publish option */}
                {canPublish && <>
                <button
                  disabled={updatingStatus || isPublished}
                  onClick={handlePublish}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "var(--radius-lg)",
                    border: "none",
                    cursor: isPublished ? "default" : "pointer",
                    background: isPublished ? "var(--color-green-bg)" : "transparent",
                    transition: "background var(--transition-fast)",
                    textAlign: "left",
                    opacity: updatingStatus ? 0.7 : 1,
                  }}
                  onMouseEnter={(e) => { if (!isPublished) (e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg3)"; }}
                  onMouseLeave={(e) => { if (!isPublished) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--color-green)", flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-text)", margin: "0 0 1px" }}>Publish Agent</p>
                    <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>Schedules & AI auto-replies run by themselves</p>
                  </div>
                  {isPublished && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--color-green)" }}>Active</span>}
                </button>

                {/* Unpublish option */}
                <button
                  disabled={updatingStatus || !isPublished}
                  onClick={handleUnpublish}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "var(--radius-lg)",
                    border: "none",
                    cursor: !isPublished ? "default" : "pointer",
                    background: !isPublished ? "var(--color-bg3)" : "transparent",
                    transition: "background var(--transition-fast)",
                    textAlign: "left",
                    opacity: updatingStatus ? 0.7 : 1,
                  }}
                  onMouseEnter={(e) => { if (isPublished) (e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg3)"; }}
                  onMouseLeave={(e) => { if (isPublished) (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--color-text4)", flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-text)", margin: "0 0 1px" }}>Unpublish (Draft)</p>
                    <p style={{ fontSize: 11, color: "var(--color-text3)", margin: 0 }}>Nothing runs by itself — you work manually</p>
                  </div>
                  {!isPublished && <span style={{ fontSize: 10, fontWeight: 700, color: "var(--color-text4)" }}>Draft</span>}
                </button>
                </>}
              </div>
            )}
          </div>
        )}

        {/* AI assistant */}
        {isSuperadmin && currentPage !== "superadmin" && (
          <button
            onClick={() => router.push("/admin")}
            title="Open the superadmin panel"
            style={{
              display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 9px",
              borderRadius: "var(--radius-full)", background: "rgba(245,158,11,0.12)",
              border: "1px solid rgba(245,158,11,0.35)", color: "#f59e0b",
              fontSize: 11, fontWeight: 500, cursor: "pointer",
            }}
          >
            <IconShield size={12} stroke={1.75} />
            <span className="hidden sm:inline">Admin</span>
          </button>
        )}
        <button
          onClick={() => setAssistantOpen(!assistantOpen)}
          title="AI assistant — set up and run anything by chat (⌘J / Ctrl+J)"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 9px",
            borderRadius: "var(--radius-full)",
            background: assistantOpen ? "rgba(139,92,246,0.22)" : "linear-gradient(135deg, rgba(139,92,246,0.16), rgba(108,99,255,0.16))",
            border: "1px solid rgba(139,92,246,0.35)",
            color: "#a78bfa",
            fontSize: 11,
            fontWeight: 500,
            cursor: "pointer",
            transition: "all var(--transition-fast)",
          }}
        >
          <IconSparkles size={12} stroke={1.75} />
          <span className="hidden sm:inline">Ask AI</span>
        </button>

        {/* Add Lead */}
        <button
          onClick={onAddLead}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 9px",
            borderRadius: "var(--radius-full)",
            background: "var(--color-bg2)",
            border: "1px solid var(--color-bg4)",
            color: "var(--color-text2)",
            fontSize: 11,
            fontWeight: 500,
            cursor: "pointer",
            transition: "all var(--transition-fast)",
            boxShadow: "none",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg3)";
            (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--color-bg5)";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLButtonElement).style.background = "var(--color-bg2)";
            (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--color-bg4)";
          }}
        >
          <IconPlus size={12} stroke={1.75} />
          <span className="hidden sm:inline">Add lead</span>
        </button>

        {/* Sync Sources */}
        <button
          onClick={onSyncApify}
          disabled={syncing || isSyncLocked}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: "3px 10px",
            borderRadius: "var(--radius-full)",
            background: isSyncLocked ? "var(--color-red)" : "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))",
            border: "none",
            color: "#fff",
            fontSize: 11,
            fontWeight: 500,
            cursor: (syncing || isSyncLocked) ? "not-allowed" : "pointer",
            opacity: (syncing || isSyncLocked) ? 0.75 : 1,
            transition: "all var(--transition-fast)",
            boxShadow: "none",
          }}
          onMouseEnter={(e) => {
            if (!syncing && !isSyncLocked) (e.currentTarget as HTMLButtonElement).style.opacity = "0.9";
          }}
          onMouseLeave={(e) => {
            if (!syncing && !isSyncLocked) (e.currentTarget as HTMLButtonElement).style.opacity = "1";
          }}
        >
          <IconRefresh size={12} stroke={1.75} className={syncing ? "animate-spin" : ""} />
          <span className="hidden sm:inline">{isSyncLocked ? "Limit Exceeded" : (syncing ? "Syncing…" : "Sync Sources")}</span>
          <span className="sm:hidden">{isSyncLocked ? "Locked" : (syncing ? "…" : "Sync")}</span>
        </button>

        <ThemeToggle />

        {/* Profile avatar */}
        <button
          onClick={() => router.push(`/profile/${activeAgent?._id || "default"}`)}
          title={`${userName} — View profile`}
          aria-label={`Profile: ${userName}`}
          style={{
            width: 24,
            height: 24,
            borderRadius: "50%",
            background: bgColor,
            border: currentPage === "profile" ? `1.5px solid ${bgColor}` : "1.5px solid transparent",
            boxShadow: currentPage === "profile" ? `0 0 0 1.5px ${bgColor}44` : "none",
            color: "#fff",
            fontSize: 10,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transition: "box-shadow var(--transition-fast), border-color var(--transition-fast)",
            flexShrink: 0,
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.boxShadow = `0 0 0 2px ${bgColor}44`)}
          onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.boxShadow = currentPage === "profile" ? `0 0 0 1.5px ${bgColor}44` : "none")}
        >
          {initials}
        </button>
      </div>
    </header>
  );
}
