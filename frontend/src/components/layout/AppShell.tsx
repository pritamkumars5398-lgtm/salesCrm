"use client";
import { crmFetch } from "@/lib/api/client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAppStore } from "@/store/useAppStore";
import { VALID_PAGES } from "@/lib/constants/pages";
import Sidebar from "@/components/layout/Sidebar";
import UsageAlerts from "@/components/billing/UsageAlerts";
import AdminShell from "@/components/admin/AdminShell";
import Topbar from "@/components/layout/Topbar";
import ConversationDrawer from "@/components/drawer/ConversationDrawer";
import ToastContainer from "@/components/ui/Toast";
import ErrorAlert from "@/components/ui/ErrorAlert";
import ScheduleRunDock from "@/components/crons/ScheduleRunDock";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import AddLeadModal from "@/components/ui/AddLeadModal";
import SyncPanel from "@/components/ui/SyncPanel";
import SyncPreviewModal from "@/components/sync/SyncPreviewModal";
import AssistantPanel from "@/components/assistant/AssistantPanel";
import DashboardLoader from "@/components/ui/DashboardLoader";
import type { Agent, OrganizationSummary } from "@/store/types";
import { useIsMobile } from "@/hooks/useMediaQuery";
import "@/lib/devFetchLogger";
import "@/lib/session-guard";

/**
 * The app chrome (sidebar, topbar, drawer, modals) plus the session bootstrap.
 *
 * Rendered from the ROOT layout on purpose. A layout under `/[page]/[agentId]`
 * remounts whenever the `[page]` segment changes, which is what made every
 * sidebar click re-run the bootstrap and refetch the sidebar's own data. The
 * root layout has no dynamic segments, so this subtree survives navigation and
 * only `children` swaps out.
 *
 * Routes that are not app pages (landing, login, signup) render bare.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const segment = pathname.split("/")[1] ?? "";
  const isAppRoute = (VALID_PAGES as readonly string[]).includes(segment);

  // The superadmin panel has its own frame (menu, auth check) - not the customer sidebar.
  if (segment === "admin") return <AdminShell>{children}</AdminShell>;
  if (!isAppRoute) return <>{children}</>;
  return <Shell>{children}</Shell>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [, pageParam, agentIdParam] = pathname.split("/");
  const isMobile = useIsMobile();

  const router = useRouter();
  const {
    agents, activeAgent, agentsLoaded, setAgents, setAgentsLoaded, setActiveAgent,
    showToast, login, setIsSuperadmin, setOrganizations, logout, syncing, syncRuns, syncNote, syncPanelOpen, setSyncPanelOpen,
    runApifySync, cancelSyncRun, addLeadOpen, setAddLeadOpen,
  } = useAppStore();
  const [mounted, setMounted] = useState(false);

  const [syncPreviewFor, setSyncPreviewFor] = useState<string | null>(null);
  // A preview is for one workspace - drop it when the user switches.
  useEffect(() => { setSyncPreviewFor(null); }, [activeAgent?._id]);

  // "Sync Sources" first shows what will run; the sync starts from the preview.
  function handleSyncApify() {
    const agentId = useAppStore.getState().activeAgent?._id;
    if (agentId) setSyncPreviewFor(agentId);
  }

  function startSync(agentId: string, target: { groupId?: string; keyword?: string; locations?: string[]; total?: number } = {}) {
    setSyncPreviewFor(null);
    setSyncGroupId(undefined);
    runApifySync(agentId, { ...target, onLimitReached: () => router.push(`/plans/${agentId}`) });
  }

  // "Find leads for this group" on the Leads page opens the same preview, with that group picked.
  const [syncGroupId, setSyncGroupId] = useState<string | undefined>(undefined);
  useEffect(() => {
    const open = (e: Event) => {
      const agentId = useAppStore.getState().activeAgent?._id;
      if (!agentId) return;
      setSyncGroupId((e as CustomEvent<{ groupId?: string }>).detail?.groupId);
      setSyncPreviewFor(agentId);
    };
    window.addEventListener("crm:find-leads-for-group", open);
    return () => window.removeEventListener("crm:find-leads-for-group", open);
  }, []);

  // Keep the active agent in step with the URL (agent switch, deep link, back button).
  useEffect(() => {
    if (agents.length === 0 || !agentIdParam) return;
    const match = agents.find((a) => a._id === agentIdParam);
    if (match) {
      if (activeAgent?._id !== agentIdParam) setActiveAgent(match);
    } else {
      setActiveAgent(agents[0]);
      router.replace(`/${pageParam || "dashboard"}/${agents[0]._id}`);
    }
  }, [agentIdParam, agents, activeAgent?._id, pageParam, setActiveAgent, router]);

  // Session bootstrap. Runs once for the whole session, not once per navigation.
  // The server decides who is signed in and which workspaces they may open.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let me: {
        user: { name: string; email: string; isSuperadmin: boolean };
        organizations: OrganizationSummary[];
        workspaces: Agent[];
      };
      try {
        const res = await crmFetch("/api/auth/me");
        if (res.status === 401) {
          localStorage.removeItem("sa_user");
          router.replace("/");
          return;
        }
        if (!res.ok) throw new Error(`status ${res.status}`);
        me = await res.json();
      } catch {
        showToast("Could not connect to the server", "error");
        return;
      }
      if (cancelled) return;

      login(me.user.name, me.user.email);
      setIsSuperadmin(me.user.isSuperadmin);
      if (me.user.isSuperadmin) {
        router.replace("/admin");
        return;
      }
      setOrganizations(me.organizations);

      let workspaces = me.workspaces;
      const canCreate = me.organizations.some((o) => o.role !== "member");
      if (workspaces.length === 0 && canCreate) {
        // First visit after signup: create the first workspace from what the signup form collected.
        let onboarding: Record<string, string> = {};
        try {
          onboarding = JSON.parse(localStorage.getItem("sa_onboarding") || "{}");
        } catch (e) {
          console.error("[onboarding parse error]", e);
        }
        const res = await crmFetch("/api/agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: onboarding.businessName || `${me.user.name.split(" ")[0]}'s business`,
            templateId: "blank",
            onlyIfNone: true,
            settings: {
              brandName: onboarding.businessName || "",
              businessWebsite: onboarding.businessWebsite || "",
              businessPhone: onboarding.businessPhone || "",
              businessServices: onboarding.businessServices || "",
              docLink: onboarding.docLink || "",
              customPrompt: onboarding.customPrompt || "",
              followUpDays: onboarding.followUpDays || "3",
            },
          }),
        });
        if (res.ok) {
          workspaces = [await res.json()];
        } else if (res.status === 409) {
          // A workspace exists but wasn't listed (e.g. migrated just now) - ask again.
          const again = await crmFetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).catch(() => null);
          workspaces = again?.workspaces ?? [];
        } else {
          showToast((await res.json().catch(() => ({}))).error || "Could not create your workspace", "error");
        }
      }
      localStorage.removeItem("sa_onboarding");
      if (cancelled) return;

      setAgents(workspaces);
      setAgentsLoaded(true);
      setMounted(true);

      const match = workspaces.find((a) => a._id === agentIdParam);
      if (match) {
        setActiveAgent(match);
      } else if (workspaces.length > 0) {
        setActiveAgent(workspaces[0]);
        router.replace(`/${pageParam || "dashboard"}/${workspaces[0]._id}`);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (!mounted) {
    return <DashboardLoader />;
  }

  if (agents.length === 0) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-bg px-4 text-center">
        <p className="text-[15px] font-semibold text-text">You don&apos;t have access to a workspace yet</p>
        <p className="max-w-sm text-[13px] text-text3">
          Ask an admin of your organization to give you access to a workspace, then reload this page.
        </p>
        <button
          onClick={() => { logout(); router.replace("/"); }}
          className="mt-2 rounded-lg border border-bg4 bg-bg2 px-4 py-2 text-[13px] font-semibold text-text2"
        >
          Log out
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: "var(--color-bg)" }}
    >
      <Sidebar />

      <div
        className="flex flex-col flex-1 overflow-hidden"
        style={{
          margin: isMobile ? 0 : "10px 10px 10px 0",
          borderRadius: isMobile ? 0 : "var(--radius-xl)",
          background: "var(--color-bg2)",
          border: isMobile ? "none" : "1px solid color-mix(in srgb, var(--color-bg4) 55%, transparent)",
          boxShadow: "none",
          minWidth: 0,
        }}
      >
        <Topbar onAddLead={() => setAddLeadOpen(true)} onSyncApify={handleSyncApify} syncing={syncing} />
        <UsageAlerts />

        <div className="flex flex-1 overflow-hidden">
          {/* Fixed-height frame: each page scrolls its own inner area (see [page]/[agentId]/page.tsx). */}
          <div key={pathname} className="flex-1 min-w-0 h-full overflow-hidden animate-fade-in flex flex-col">
            {children}
          </div>
          <ConversationDrawer />
        </div>
      </div>

      <AddLeadModal open={addLeadOpen} onClose={() => setAddLeadOpen(false)} />
      {syncPreviewFor && (
        <SyncPreviewModal
          agentId={syncPreviewFor}
          workspaceName={agents.find((a) => a._id === syncPreviewFor)?.name}
          initialGroupId={syncGroupId}
          onStart={(target) => startSync(syncPreviewFor, target)}
          onClose={() => { setSyncPreviewFor(null); setSyncGroupId(undefined); }}
        />
      )}
      <SyncPanel
        runs={syncRuns}
        syncing={syncing}
        note={syncNote}
        open={syncPanelOpen}
        onClose={() => setSyncPanelOpen(false)}
        onCancel={(runId) => {
          if (activeAgent) cancelSyncRun(activeAgent._id, runId);
        }}
      />
      <AssistantPanel />
      <ScheduleRunDock />
      <ToastContainer />
      <ConfirmDialog />
      <ErrorAlert />
    </div>
  );
}
