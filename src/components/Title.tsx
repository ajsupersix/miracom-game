const SPARKLES = [
  { className: "-left-1 -top-3 text-base", delay: "0s" },
  { className: "-right-1 top-1 text-xs", delay: "1.1s" },
  { className: "right-1/4 -bottom-3 text-[10px]", delay: "2s" },
];

export default function Title({ className = "text-2xl" }: { className?: string }) {
  return (
    <h1 className={`relative inline-block px-4 text-center font-bold leading-snug tracking-tight ${className}`}>
      <span className="block">미라콤아이앤씨 People팀</span>
      <span className="gold-text block">2026 송년회</span>
      {SPARKLES.map((s) => (
        <span key={s.delay} aria-hidden className={`sparkle absolute text-gold ${s.className}`} style={{ animationDelay: s.delay }}>
          ✦
        </span>
      ))}
    </h1>
  );
}
