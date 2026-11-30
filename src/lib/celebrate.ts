import confetti from "canvas-confetti";

/** 골드·블루 색종이 축하 효과 */
export function celebrate() {
  const base = {
    colors: ["#e5c07b", "#fff4d6", "#007dc5", "#ffffff"],
    disableForReducedMotion: true,
    zIndex: 50,
  };
  confetti({ ...base, particleCount: 160, spread: 90, origin: { y: 0.65 } });
  setTimeout(() => {
    confetti({ ...base, particleCount: 80, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    confetti({ ...base, particleCount: 80, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
  }, 350);
}
