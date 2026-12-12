import { useRef, useEffect } from "react";
import { friendlyErrorLine } from "@/lib/friendly-error";
import { IconAlertCircle, IconChecks, IconFileText, IconDownload, IconRefresh } from "@tabler/icons-react";
import type { Message, Lead } from "@/store/types";

function formatTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface Props { 
  messages: Message[]; 
  lead: Lead; 
  agentTyping?: boolean; 
  leadTyping?: boolean;
  onRetry?: (msg: Message, index: number) => void;
}

export default function WAConvo({ messages, lead, agentTyping, leadTyping, onRetry }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => { bodyRef.current?.scrollTo(0, bodyRef.current.scrollHeight); }, [messages, agentTyping, leadTyping]);

  return (
    <div ref={bodyRef} className="h-full overflow-y-auto flex flex-col gap-2 p-4" style={{ background: "var(--color-bg)" }}>
      {/* WA header */}
      <div
        className="flex items-center gap-3 -mx-4 -mt-4 mb-3 px-4 py-3 border-b flex-shrink-0"
        style={{ background: "var(--color-bg3)", borderColor: "rgba(0,0,0,0.08)" }}
      >
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0 shadow-sm"
          style={{ background: "linear-gradient(135deg, #22c97a, #10b981)", color: "#fff" }}
        >
          {lead.fullName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
        </div>
        <div>
          <div className="text-[13.5px] font-semibold" style={{ color: "var(--color-text)" }}>{lead.fullName}</div>
          <div className="text-[11.5px]" style={{ color: "var(--color-text3)" }}>{lead.phone || "WhatsApp"}</div>
        </div>
      </div>

      <div className="text-center my-1 flex-shrink-0">
        <span className="text-[10.5px] px-2.5 py-0.5 rounded-full font-medium" style={{ background: "var(--color-bg4)", color: "var(--color-text3)" }}>
          WhatsApp Chat
        </span>
      </div>

      {messages.length === 0 && (
        <p className="text-center text-[12px] mt-8" style={{ color: "var(--color-text3)" }}>No WhatsApp messages yet</p>
      )}

      {messages.map((msg, i) => {
        const isAgent = msg.role === "agent";
        const deliveryStatus = isAgent ? (msg.meta?.deliveryStatus as string | undefined) : undefined;
        const isFailed = deliveryStatus === "failed";
        const isSending = deliveryStatus === "sending";
        const failureReason = typeof msg.meta?.error === "string" && msg.meta.error ? friendlyErrorLine(msg.meta.error) : "Failed to send";
        const rawMediaUrl = (msg.meta?.mediaUrl as string | undefined) || (msg.content.startsWith("http") && /\.(jpeg|jpg|gif|png|webp|pdf|doc|docx)/i.test(msg.content) ? msg.content : null);
        const mediaUrl = rawMediaUrl && rawMediaUrl.includes("api.twilio.com")
          ? `/api/whatsapp/media?agentId=${lead.agentId}&url=${encodeURIComponent(rawMediaUrl)}`
          : rawMediaUrl;

        const bubbleBg = isFailed
          ? "rgba(239, 68, 68, 0.08)"
          : isAgent
            ? "rgba(34, 201, 122, 0.08)"
            : "var(--color-bg3)";
        const bubbleBorder = isFailed
          ? "rgba(239, 68, 68, 0.35)"
          : isAgent
            ? "rgba(34, 201, 122, 0.18)"
            : "rgba(0,0,0,0.06)";

        const statusFooter = (
          <div className="flex items-center justify-end gap-1.5 mt-1 text-[9.5px]" style={{ color: "var(--color-text3)" }}>
            <span>{formatTime(msg.timestamp)}</span>
            {isAgent && isSending && (
              <span className="inline-flex items-center gap-1 text-[10px]" style={{ color: "var(--color-text3)" }}>
                <IconRefresh size={11} className="animate-spin" /> Sending
              </span>
            )}
            {isAgent && isFailed && (
              <span className="inline-flex items-center gap-1.5" title={failureReason}>
                <IconAlertCircle size={12} className="text-red-500" />
                {onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(msg, i)}
                    className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-red-400 hover:text-red-300 bg-transparent border-none p-0 cursor-pointer underline"
                  >
                    <IconRefresh size={10} /> Retry
                  </button>
                )}
              </span>
            )}
            {isAgent && !isFailed && !isSending && <IconChecks size={11} style={{ color: "#22c97a" }} />}
          </div>
        );

        return (
          <div key={i} className={`flex flex-col mb-1.5 ${isAgent ? "items-end" : "items-start"}`}>
            {!isAgent && (
              <span className="text-[10px] font-bold mb-1 px-1" style={{ color: "#22c97a" }}>{lead.fullName}</span>
            )}
            
            {mediaUrl ? (
              <div
                className="max-w-[80%] p-1 shadow-sm border"
                style={{
                  borderRadius: isAgent ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                  background: bubbleBg,
                  borderColor: bubbleBorder,
                }}
              >
                {/\.(pdf|doc|docx)/i.test(mediaUrl) ? (
                  <a 
                    href={mediaUrl} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex items-center gap-3 p-3 rounded-[10px] transition-colors"
                    style={{ background: "var(--color-bg4)", textDecoration: "none" }}
                  >
                    <div className="w-8 h-8 rounded bg-blue-500/10 flex items-center justify-center flex-shrink-0 text-blue-500">
                      <IconFileText size={18} />
                    </div>
                    <div className="flex-1 overflow-hidden">
                      <div className="text-[12px] font-medium truncate" style={{ color: "var(--color-text)" }}>
                        {mediaUrl.split('/').pop() || "Document"}
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: "var(--color-text3)" }}>
                        Click to view
                      </div>
                    </div>
                    <IconDownload size={16} style={{ color: "var(--color-text3)" }} />
                  </a>
                ) : (
                  <>
                    <img 
                      src={mediaUrl} 
                      alt="WhatsApp Media" 
                      className="max-w-full rounded-[10px] object-cover max-h-[220px] block" 
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                        const fallback = e.currentTarget.parentElement?.querySelector(".img-fallback");
                        if (fallback) (fallback as HTMLElement).style.display = "block";
                      }}
                    />
                    <div className="img-fallback hidden px-2 py-1.5 text-[13px] leading-[1.5]" style={{ color: "var(--color-text)", wordBreak: "break-word" }}>
                      {msg.content}
                    </div>
                  </>
                )}
                <div className="px-1.5 pb-0.5">{statusFooter}</div>
              </div>
            ) : (
              <div
                className={`max-w-[80%] px-3 py-2 text-[13px] leading-[1.5] shadow-sm whitespace-pre-wrap border font-[family-name:var(--font-sans)]`}
                style={{
                  borderRadius: isAgent ? "14px 14px 2px 14px" : "14px 14px 14px 2px",
                  background: bubbleBg,
                  borderColor: bubbleBorder,
                  color: "var(--color-text)",
                  wordBreak: "break-word",
                }}
              >
                {msg.content}
                {statusFooter}
              </div>
            )}
          </div>
        );
      })}

      {leadTyping && (
        <div className="flex flex-col items-start mb-1.5 animate-pulse">
          <span className="text-[10px] font-bold mb-1 px-1" style={{ color: "#22c97a" }}>{lead.fullName}</span>
          <div
            className="px-3 py-2 border flex items-center gap-1 shadow-sm"
            style={{
              borderRadius: "14px 14px 14px 2px",
              background: "var(--color-bg3)",
              borderColor: "rgba(0,0,0,0.06)",
              minHeight: 33,
            }}
          >
            <div className="flex gap-1 items-center px-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        </div>
      )}

      {agentTyping && (
        <div className="flex flex-col items-end mb-1.5 animate-pulse">
          <div
            className="px-3 py-2 border flex items-center gap-1 shadow-sm"
            style={{
              borderRadius: "14px 14px 2px 14px",
              background: "rgba(34, 201, 122, 0.08)",
              borderColor: "rgba(34, 201, 122, 0.18)",
              minHeight: 33,
            }}
          >
            <div className="flex gap-1 items-center px-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "0ms" }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "150ms" }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#22c97a] animate-bounce" style={{ animationDelay: "300ms" }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
