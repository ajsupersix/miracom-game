export type Tab = {
  id: string;
  label: string;
  /** live: LIVE 배지 / soon: 곧 시작 */
  badge?: "live" | "soon";
};

type Props = { tabs: Tab[]; selected: string; onSelect: (id: string) => void; className?: string };

export default function GameTabs({ tabs, selected, onSelect, className = "" }: Props) {
  return (
    <div role="tablist" aria-label="리더보드" className={`-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,transparent,#000_14px,#000_calc(100%-28px),transparent)] [scrollbar-width:none] ${className}`}>
      {tabs.map((tab) => {
        const active = tab.id === selected;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={(event) => {
              onSelect(tab.id);
              event.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
            }}
            className={`flex min-h-11 shrink-0 snap-center items-center gap-2 rounded-full border px-4 py-2 font-bold transition-colors ${
              active ? "border-gold bg-gold text-ink shadow-[0_0_18px_-4px_rgba(229,192,123,0.7)]" : "border-white/25 bg-white/5 text-white/75"
            } ${tab.badge === "soon" && !active ? "opacity-70" : ""}`}
          >
            {tab.label}
            {tab.badge === "live" && (
              <span className="rounded bg-danger-fill px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-white motion-safe:animate-pulse">
                LIVE
              </span>
            )}
            {tab.badge === "soon" && (
              <span className={`text-xs font-normal ${active ? "text-ink/70" : "text-white/70"}`}>곧 시작</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
