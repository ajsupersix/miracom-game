export default function Title({ className = "text-2xl" }: { className?: string }) {
  return (
    <h1 className={`inline-block px-4 text-center font-bold leading-snug tracking-tight ${className}`}>
      <span className="block">미라콤아이앤씨 People팀</span>
      <span className="gold-text block">2026 송년회</span>
    </h1>
  );
}
