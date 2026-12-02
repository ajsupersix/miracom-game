import { redirect } from "next/navigation";

/** 관리자 화면은 /host 탭으로 옮겼다. (팀 배정은 /host/teams, 기록 초기화는 /host/admin) */
export default function AdminPage() {
  redirect("/host/teams");
}
