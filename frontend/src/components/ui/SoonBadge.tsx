/** Small yellow "Soon" pill for features that aren't live yet. */
export default function SoonBadge({ label = "Soon" }: { label?: string }) {
  return (
    <span
      className="text-[9.5px] font-bold uppercase tracking-wide px-1.5 py-px rounded-full whitespace-nowrap"
      style={{ background: "rgba(245,213,71,0.35)", color: "#7a5b00" }}
    >
      {label}
    </span>
  );
}
