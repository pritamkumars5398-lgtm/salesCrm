import type { StateCreator } from "zustand";
import type { Page, Lead, Channel, DrawerState } from "../types";
import { applyTheme, readStoredTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";
import type { AppState } from "../useAppStore";
import { friendlyToastText, type FriendlyError } from "@/lib/friendly-error";

export interface Toast {
  id: string;
  message: string;
  type: "success" | "error";
}

export interface ConfirmRequest {
  title: string;
  message?: string;
  /** Label of the button that goes ahead; defaults to "Confirm". */
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for anything destructive (hanging up, deleting). */
  danger?: boolean;
}

/** The open request plus the resolver that askConfirm() is awaiting. */
interface PendingConfirm extends ConfirmRequest {
  resolve: (ok: boolean) => void;
}

export interface UiSlice {
  currentPage: Page;
  setPage: (page: Page) => void;

  drawer: DrawerState;
  openDrawer: (lead: Lead, channel: Channel) => void;
  closeDrawer: () => void;
  setDrawerChannel: (channel: Channel) => void;

  toasts: Toast[];
  /**
   * Error toasts are translated into plain English. Setup problems that block
   * work (AI voice, phone line, WhatsApp/email setup, credits) open the
   * centered alert instead. Pass `{ raw: true }` to show the text as is.
   */
  showToast: (message: string, type?: "success" | "error", opts?: { raw?: boolean }) => void;
  dismissToast: (id: string) => void;

  errorAlert: { error: FriendlyError; eyebrow?: string; at: number } | null;
  showErrorAlert: (error: FriendlyError, eyebrow?: string) => void;
  closeErrorAlert: () => void;

  /**
   * Replaces window.confirm: resolves true when the user goes ahead.
   * The dialog itself is rendered once per shell by <ConfirmDialog />.
   */
  confirmRequest: PendingConfirm | null;
  askConfirm: (request: ConfirmRequest) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;

  loading: Record<string, boolean>;
  setLoading: (key: string, val: boolean) => void;

  sidebarOpenMobile: boolean;
  setSidebarOpenMobile: (open: boolean) => void;

  /** AI assistant side panel */
  assistantOpen: boolean;
  setAssistantOpen: (open: boolean) => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;

  /** Shared: the modal is rendered by the shell layout but opened from Topbar and Leads. */
  addLeadOpen: boolean;
  setAddLeadOpen: (open: boolean) => void;

  /** "system" follows the OS; light/dark are an explicit, persisted override. */
  theme: Theme;
  setTheme: (theme: Theme) => void;
  /** Adopt whatever the pre-paint script already put on <html>. */
  initTheme: () => void;
}

export const createUiSlice: StateCreator<AppState, [], [], UiSlice> = (set, get) => ({
  currentPage: "dashboard",
  setPage: (page) => set({ currentPage: page }),

  drawer: { open: false, lead: null, channel: "whatsapp" },
  openDrawer: (lead, channel) => set({ drawer: { open: true, lead, channel } }),
  closeDrawer: () => set((s) => ({ drawer: { ...s.drawer, open: false, lead: null } })),
  setDrawerChannel: (channel) => set((s) => ({ drawer: { ...s.drawer, channel } })),

  toasts: [],
  showToast: (message, type = "success", opts) => {
    if (type === "error" && !opts?.raw) {
      const { text, error } = friendlyToastText(String(message ?? ""), !!get().isSuperadmin);
      if (error.blocking) {
        get().showErrorAlert(error);
        return;
      }
      message = text;
    }
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ toasts: [...s.toasts, { id, message, type }] }));
    // Errors stay longer so infra reasons (ElevenLabs, bridge, etc.) can be read.
    setTimeout(() => get().dismissToast(id), type === "error" ? 8000 : 2500);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  errorAlert: null,
  showErrorAlert: (error, eyebrow) => {
    const open = get().errorAlert;
    // The same problem again while it's open (e.g. every lead in a batch): keep one alert.
    if (open && open.error.title === error.title) return;
    set({ errorAlert: { error, eyebrow, at: Date.now() } });
  },
  closeErrorAlert: () => set({ errorAlert: null }),

  confirmRequest: null,
  askConfirm: (request) =>
    new Promise<boolean>((resolve) => {
      // A second ask while one is open: answer the first "no" so its caller unblocks.
      get().confirmRequest?.resolve(false);
      set({ confirmRequest: { ...request, resolve } });
    }),
  resolveConfirm: (ok) => {
    const pending = get().confirmRequest;
    set({ confirmRequest: null });
    pending?.resolve(ok);
  },

  loading: {},
  setLoading: (key, val) =>
    set((s) => ({ loading: { ...s.loading, [key]: val } })),

  sidebarOpenMobile: false,
  setSidebarOpenMobile: (open) => set({ sidebarOpenMobile: open }),

  assistantOpen: false,
  setAssistantOpen: (open) => set({ assistantOpen: open }),

  sidebarCollapsed: false,
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  addLeadOpen: false,
  setAddLeadOpen: (addLeadOpen) => set({ addLeadOpen }),

  theme: "light",
  setTheme: (theme) => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // private mode / storage disabled - the theme still applies for this session
    }
    set({ theme });
  },
  initTheme: () => {
    const theme = readStoredTheme();
    applyTheme(theme);
    set({ theme });
  },
});
