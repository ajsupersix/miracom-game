export type Tab = {
  id: string;
  label: string;
  /** live: LIVE 배지 / soon: 곧 시작 */
  badge?: "live" | "soon";
};

type Props = { tabs: Tab[]; selected: string; onSelect: (id: string) => void; className?: string };

export default function GameTabs({ tabs, selected, onSelect, className = "" }: Props) {
  return (
    <div role="tablist" aria-label="리더보드" className={`flex gap-2 overflow-x-auto pb-1 ${className}`}>
      {tabs.map((tab) => {
        const active = tab.id === selected;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(tab.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 font-bold ${
              active ? "border-gold bg-gold text-ink" : "border-white/20 text-white/70"
            } ${tab.badge === "soon" && !active ? "opacity-70" : ""}`}
          >
            {tab.label}
            {tab.badge === "live" && (
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-white motion-safe:animate-pulse">
                LIVE
              </span>
            )}
            {tab.badge === "soon" && (
              <span className={`text-xs font-normal ${active ? "text-ink/70" : "text-white/60"}`}>곧 시작</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
