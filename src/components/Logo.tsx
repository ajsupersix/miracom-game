import Image from "next/image";

/** public/logo.png를 어두운 배경에 맞춰 흰색(CI White 버전)으로 표시한다. */
export default function Logo({ className = "h-5 w-auto" }: { className?: string }) {
  return (
    <Image
      src="/logo.png"
      alt="MIRACOM"
      width={592}
      height={112}
      loading="eager"
      className={`brightness-0 invert ${className}`}
    />
  );
}
