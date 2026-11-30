import type { Game } from "@/lib/types";

type Props = { games: Game[]; selected: string; onSelect: (id: string) => void; className?: string };

export default function GameTabs({ games, selected, onSelect, className = "" }: Props) {
  return (
    <div role="tablist" aria-label="게임" className={`flex gap-2 overflow-x-auto ${className}`}>
      {games.map((g) => (
        <button
          key={g.id}
          role="tab"
          aria-selected={g.id === selected}
          onClick={() => onSelect(g.id)}
          className={`shrink-0 rounded-full border px-4 py-2 font-bold ${
            g.id === selected ? "border-gold bg-gold text-ink" : "border-white/20 text-white/70"
          }`}
        >
          {g.title}
        </button>
      ))}
    </div>
  );
}
