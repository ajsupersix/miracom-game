// 카카오톡 등 공유 미리보기용 public/og-image.png(1200×630)를 만든다.
// 현수막(public/banner.png)을 잘리지 않게 가운데에 두고, 위아래는 현수막 배경색으로 채운다.
// 실행: node scripts/make-og.mjs   (현수막 이미지를 바꾼 뒤 다시 실행)
import sharp from "sharp";

const W = 1200;
const H = 630;
const BG = "#00302f"; // 현수막 가장자리 색
const GOLD = "#e5c07b";
const PAD = 40; // 좌우 여백

const banner = await sharp("public/banner.png")
  .resize({ width: W - PAD * 2, kernel: "lanczos3" })
  .toBuffer({ resolveWithObject: true });
const { width: bw, height: bh } = banner.info;
const left = Math.round((W - bw) / 2);
const top = Math.round((H - bh) / 2);

// 현수막 위아래에 얇은 골드 선과 반짝임
const sparkle = (x, y, r) =>
  `<path d="M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r}Z" fill="${GOLD}" opacity="0.85"/>`;
const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect x="${left}" y="${top - 28}" width="${bw}" height="2" fill="${GOLD}" opacity="0.7"/>
  <rect x="${left}" y="${top + bh + 26}" width="${bw}" height="2" fill="${GOLD}" opacity="0.7"/>
  ${sparkle(150, 120, 16)}${sparkle(1060, 170, 11)}${sparkle(300, 520, 12)}${sparkle(980, 505, 18)}${sparkle(600, 85, 8)}
</svg>`);

await sharp({ create: { width: W, height: H, channels: 3, background: BG } })
  .composite([
    { input: overlay },
    { input: banner.data, left, top },
  ])
  .png({ compressionLevel: 9 })
  .toFile("public/og-image.png");

const meta = await sharp("public/og-image.png").metadata();
console.log(`public/og-image.png ${meta.width}x${meta.height} (현수막 ${bw}x${bh}, 위치 ${left},${top})`);
