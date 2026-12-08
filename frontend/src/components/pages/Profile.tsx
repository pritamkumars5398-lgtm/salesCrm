"use client";
import { crmFetch } from "@/lib/api/client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconUser, IconLock, IconLogout, IconCheck, IconBuildingSkyscraper,
  IconShield,
} from "@tabler/icons-react";
import { useAppStore } from "@/store/useAppStore";

function avatarColor(name: string) {
  const colors = ["var(--color-primary)", "#0891b2", "#059669", "#d97706", "#dc2626", "#7c3aed", "#db2777"];
  const i = name.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0) % colors.length;
  return colors[i];
}

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

export default function Profile() {
  const router = useRouter();
  const { userName, userEmail, logout, showToast, askConfirm } = useAppStore();

  const [name, setName]         = useState(userName);
  const [email]                 = useState(userEmail);
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw]       = useState("");
  const [saved, setSaved]       = useState<string | null>(null);

  const bg       = avatarColor(userName || "U");
  const initials = getInitials(userName || "U");

  async function saveProfile() {
    const res = await crmFetch("/api/auth/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      showToast(data.error || "Could not save your name", "error");
      return;
    }
    // login() also resets the workspace list; keep the session's workspaces by only updating the cached name.
    localStorage.setItem("sa_user", JSON.stringify({ name: data.name, email: userEmail }));
    useAppStore.setState({ userName: data.name });
    setSaved("profile");
    setTimeout(() => setSaved(null), 2500);
  }

  async function savePassword() {
    if (!currentPw || !newPw) return;
    const res = await crmFetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      showToast(data.error || "Could not change the password", "error");
      return;
    }
    showToast("Password changed - other devices have been signed out.", "success");
    setSaved("password");
    setCurrentPw("");
    setNewPw("");
    setTimeout(() => setSaved(null), 2500);
  }

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "7px 10px",
    borderRadius: 8,
    border: "1px solid var(--color-bg4)",
    background: "var(--color-bg)",
    color: "var(--color-text)",
    fontSize: 12.5,
    outline: "none",
    boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 11.5,
    fontWeight: 500,
    color: "var(--color-text2)",
    display: "block",
    marginBottom: 4,
  };

  return (
    <div className="flex h-full" style={{ background: "var(--color-bg2)" }}>
      <div className="flex-1 overflow-y-auto" style={{ padding: "20px 24px 32px" }}>
        <div style={{ maxWidth: 520 }}>

          {/* Avatar + name header */}
          <div
            style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--color-bg2)",
              border: "1px solid var(--color-bg4)",
              marginBottom: 12,
            }}
          >
            <div
              style={{
                width: 40, height: 40, borderRadius: "50%",
                background: bg,
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "#fff", fontSize: 14, fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {initials}
            </div>
            <div className="min-w-0">
              <p style={{ fontSize: 14, fontWeight: 600, color: "var(--color-text)", margin: 0, lineHeight: 1.2 }}>
                {userName || "User"}
              </p>
              <p style={{ fontSize: 12, color: "var(--color-text3)", margin: "2px 0 0", lineHeight: 1.2 }}>
                {userEmail}
              </p>
              <span
                style={{
                  display: "inline-block", marginTop: 4,
                  padding: "1px 8px", borderRadius: 99,
                  background: "rgba(16,185,129,0.1)", border: "1px solid rgba(16,185,129,0.25)",
                  fontSize: 10, fontWeight: 500, color: "#059669",
                }}
              >
                Active account
              </span>
            </div>
          </div>

          {/* Personal info */}
          <Section Icon={IconUser} title="Personal information" desc="Update your name and email address">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={labelStyle}>Full name</label>
                <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </div>
              <div>
                <label style={labelStyle}>Email address</label>
                <input style={{ ...inputStyle, opacity: 0.7 }} type="email" value={email} readOnly title="Your login email can't be changed here" />
              </div>
              <SaveRow saved={saved === "profile"} onSave={saveProfile} />
            </div>
          </Section>

          {/* Password */}
          <Section Icon={IconLock} title="Password" desc="Change your login password">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={labelStyle}>Current password</label>
                <input style={inputStyle} type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} placeholder="••••••••" />
              </div>
              <div>
                <label style={labelStyle}>New password</label>
                <input style={inputStyle} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="Min. 8 characters" />
              </div>
              <SaveRow saved={saved === "password"} onSave={savePassword} label="Update password" />
            </div>
          </Section>

          {/* Workspace */}
          <Section Icon={IconBuildingSkyscraper} title="Workspace" desc="Your current plan and usage">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {[
                { label: "Plan",     value: "Free" },
                { label: "Agents",   value: "1 of 3 used" },
                { label: "Leads",    value: "Unlimited" },
                { label: "Member since", value: new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" }) },
              ].map((row) => (
                <div
                  key={row.label}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "7px 10px", borderRadius: 8,
                    background: "var(--color-bg3)",
                  }}
                >
                  <span style={{ fontSize: 12, color: "var(--color-text2)" }}>{row.label}</span>
                  <span style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text)" }}>{row.value}</span>
                </div>
              ))}
            </div>
          </Section>

          {/* Danger zone */}
          <Section Icon={IconShield} title="Account" desc="Session and account actions" danger>
            <div
              style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                padding: "8px 10px", borderRadius: 8,
                background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.15)",
              }}
            >
              <div className="min-w-0">
                <p style={{ fontSize: 12.5, fontWeight: 500, color: "var(--color-text)", margin: 0 }}>Log out</p>
                <p style={{ fontSize: 11, color: "var(--color-text3)", margin: "1px 0 0" }}>End your current session</p>
              </div>
              <button
                onClick={async () => {
                  const ok = await askConfirm({
                    title: "Log out?",
                    message: "You'll need to sign in again to get back in.",
                    confirmLabel: "Log out",
                    danger: true,
                  });
                  if (!ok) return;
                  logout();
                  router.push("/");
                }}
                style={{
                  display: "flex", alignItems: "center", gap: 5,
                  padding: "6px 12px", borderRadius: 8,
                  background: "#ef4444", color: "#fff",
                  fontSize: 12, fontWeight: 600, border: "none", cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <IconLogout size={13} /> Log out
              </button>
            </div>
          </Section>

        </div>
      </div>
    </div>
  );
}

function Section({
  Icon, title, desc, children, danger = false,
}: {
  Icon: React.ElementType;
  title: string;
  desc: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <div
      style={{
        borderRadius: 12,
        background: "var(--color-bg2)",
        border: danger ? "1px solid rgba(239,68,68,0.2)" : "1px solid var(--color-bg4)",
        overflow: "hidden",
        marginBottom: 10,
      }}
    >
      <div
        style={{
          padding: "10px 14px",
          borderBottom: "1px solid var(--color-bg4)",
          display: "flex", alignItems: "center", gap: 8,
          background: danger ? "rgba(239,68,68,0.03)" : undefined,
        }}
      >
        <span
          style={{
            width: 26, height: 26, borderRadius: 7,
            background: danger ? "rgba(239,68,68,0.1)" : "rgba(31,122,58,0.08)",
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}
        >
          <Icon size={13} style={{ color: danger ? "#ef4444" : "var(--color-primary)" }} />
        </span>
        <div className="min-w-0">
          <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--color-text)", margin: 0, lineHeight: 1.2 }}>{title}</p>
          <p style={{ fontSize: 11, color: "var(--color-text3)", margin: "1px 0 0", lineHeight: 1.2 }}>{desc}</p>
        </div>
      </div>
      <div style={{ padding: "12px 14px" }}>{children}</div>
    </div>
  );
}

function SaveRow({ saved, onSave, label = "Save changes" }: { saved: boolean; onSave: () => void; label?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
      {saved ? (
        <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 500, color: "#059669" }}>
          <IconCheck size={12} /> Saved
        </span>
      ) : <span />}
      <button
        onClick={onSave}
        style={{
          padding: "6px 14px", borderRadius: 8,
          background: "linear-gradient(135deg, var(--color-primary), var(--color-primary-light))",
          color: "#fff", fontSize: 12, fontWeight: 600,
          border: "none", cursor: "pointer",
        }}
      >
        {label}
      </button>
    </div>
  );
}
