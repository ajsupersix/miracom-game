import Image from "next/image";

/** 행사장 현수막(public/banner.png). 잘리지 않게 가로 전체 폭에 비율대로 보여 준다. */
export default function Banner({
  className = "",
  preload = false,
  sizes = "100vw",
}: {
  className?: string;
  preload?: boolean;
  sizes?: string;
}) {
  return (
    <Image
      src="/banner.png"
      alt="People팀 송년의 밤 - 소중한 여러분들이 있어 2026년이 빛났습니다."
      width={1077}
      height={227}
      sizes={sizes}
      preload={preload}
      className={`h-auto w-full object-contain ${className}`}
    />
  );
}
