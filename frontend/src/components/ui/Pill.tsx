import { STATUS_COLORS } from "@/constants/theme";

interface Props {
  status: string;
  label?: string;
}

export default function StatusPill({ status, label }: Props) {
  const cfg = STATUS_COLORS[status] ?? { pill: "bg-bg3 text-text2", label: status };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium tracking-wide uppercase border border-black/5 ${cfg.pill}`}>
      {label ?? cfg.label}
    </span>
  );
}
