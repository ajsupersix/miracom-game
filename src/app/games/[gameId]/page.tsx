import { redirect } from "next/navigation";

/** 게임 화면은 사회자의 진행에 따라 처음 화면에 표시된다. (이전 주소 호환) */
export default function GamePage() {
  redirect("/");
}
