"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Crown,
  Loader2,
  Medal,
  RefreshCw,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { isSupabaseConfigured, ScoreRow, supabase } from "@/lib/supabase";

const GAME_TYPE = "tap_battle";
const TOP_LIMIT = 10;

type ConnectionState = "connecting" | "live" | "error";

export default function LeaderboardPage() {
  const [scores, setScores] = useState<ScoreRow[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [errorMessage, setErrorMessage] = useState("");
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [highlightId, setHighlightId] = useState<string | number | null>(null);

  const prevIdsRef = useRef<Set<string | number>>(new Set());

  const fetchLeaderboard = useCallback(async (isRealtimeEvent = false) => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      setConnection("error");
      setErrorMessage(
        ".env.local에 Supabase URL 및 ANON KEY를 설정해 주세요."
      );
      return;
    }

    try {
      const { data, error, count } = await supabase
        .from("scores")
        .select("id, player_name, game_type, score, created_at", {
          count: "exact",
        })
        .eq("game_type", GAME_TYPE)
        .order("score", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(TOP_LIMIT);

      if (error) {
        throw error;
      }

      const rows = (data ?? []) as ScoreRow[];

      if (isRealtimeEvent && rows.length > 0) {
        const newlyAdded = rows.find((row) => !prevIdsRef.current.has(row.id));
        if (newlyAdded) {
          setHighlightId(newlyAdded.id);
          setTimeout(() => setHighlightId(null), 2200);
        }
      }

      prevIdsRef.current = new Set(rows.map((r) => r.id));
      setScores(rows);
      setTotalCount(count ?? rows.length);
      setErrorMessage("");
      setLastUpdated(
        new Date().toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch (err) {
      console.error("Failed to fetch leaderboard:", err);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "리더보드 데이터를 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLeaderboard(false);

    if (!isSupabaseConfigured) {
      return;
    }

    const channel = supabase
      .channel("scores-realtime-leaderboard")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "scores",
        },
        () => {
          void fetchLeaderboard(true);
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
        } else if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setConnection("error");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchLeaderboard]);

  const handleResetScores = async () => {
    if (!isSupabaseConfigured) return;

    setIsResetting(true);
    try {
      const { error } = await supabase
        .from("scores")
        .delete()
        .eq("game_type", GAME_TYPE);

      if (error) {
        throw error;
      }

      prevIdsRef.current = new Set();
      setScores([]);
      setTotalCount(0);
      setShowResetModal(false);
      setErrorMessage("");
      setLastUpdated(
        new Date().toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch (err) {
      console.error("Failed to reset scores:", err);
      setErrorMessage(
        err instanceof Error
          ? `기록 초기화 실패: ${err.message}`
          : "기록 초기화 중 오류가 발생했습니다. Supabase DELETE 정책(RLS)을 확인해 주세요."
      );
      setShowResetModal(false);
    } finally {
      setIsResetting(false);
    }
  };

  const topThree = scores.slice(0, 3);
  const restScores = scores.slice(3, 10);

  return (
    <div className="min-h-dvh w-full bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-950 text-white px-6 py-6 lg:px-10 lg:py-8 flex flex-col">
      {/* Top Bar */}
      <header className="w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-300/30 px-3.5 py-1 text-xs font-bold tracking-wider text-amber-300 mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>MIRACOM I&amp;C · PEOPLE TEAM 송년회</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight flex items-center gap-3">
            <Trophy className="w-9 h-9 lg:w-11 lg:h-11 text-amber-400 shrink-0" />
            <span className="bg-gradient-to-r from-amber-200 via-white to-cyan-300 bg-clip-text text-transparent">
              10초 광클 배틀 실시간 TOP 10
            </span>
          </h1>
        </div>

        {/* Status & Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Live Status Pill */}
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold border ${
              connection === "live"
                ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                : connection === "connecting"
                ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                : "bg-rose-500/15 border-rose-400/40 text-rose-300"
            }`}
          >
            {connection === "live" ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <Wifi className="w-3.5 h-3.5" />
                <span>REALTIME LIVE</span>
              </>
            ) : connection === "connecting" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>연결 중...</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                <span>연결 확인 필요</span>
              </>
            )}
          </div>

          {/* Participant Count */}
          <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3.5 py-2 text-xs font-bold text-slate-200">
            <Users className="w-3.5 h-3.5 text-cyan-300" />
            <span>누적 도전 {totalCount}건</span>
          </div>

          {/* Manual Refresh */}
          <button
            type="button"
            onClick={() => void fetchLeaderboard(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 transition cursor-pointer"
            title="수동 새로고침"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>새로고침</span>
          </button>

          {/* Participant Page Link */}
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/35 px-3.5 py-2 text-xs font-semibold text-indigo-100 transition"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>참가자 화면</span>
          </Link>

          {/* Reset Records Button */}
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            disabled={isResetting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 px-4 py-2 text-xs font-bold text-rose-200 transition cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>기록 초기화</span>
          </button>
        </div>
      </header>

      {/* Error Banner */}
      {errorMessage && (
        <div className="w-full max-w-7xl mx-auto mt-4 rounded-2xl bg-rose-500/15 border border-rose-400/40 px-4 py-3 text-sm text-rose-200 flex items-center gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Leaderboard Area */}
      <main className="w-full max-w-7xl mx-auto flex-1 flex flex-col justify-center py-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-300 gap-3">
            <Loader2 className="w-10 h-10 animate-spin text-amber-400" />
            <p className="text-lg font-semibold">실시간 순위를 불러오는 중...</p>
          </div>
        ) : scores.length === 0 ? (
          <div className="rounded-3xl bg-white/[0.04] border border-white/10 py-24 px-6 text-center">
            <Trophy className="w-16 h-16 text-amber-400/50 mx-auto mb-4" />
            <h2 className="text-2xl lg:text-3xl font-extrabold text-white">
              아직 등록된 기록이 없습니다
            </h2>
            <p className="mt-2 text-base lg:text-lg text-slate-400">
              참가자들이 스마트폰으로 도전을 완료하면 실시간으로 순위가 표시됩니다!
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* TOP 3 Podium Cards */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {topThree.map((entry, idx) => {
                const rank = idx + 1;
                const isHighlighted = highlightId === entry.id;

                const styles =
                  rank === 1
                    ? {
                        card: "bg-gradient-to-b from-amber-400/25 via-amber-500/10 to-slate-900/80 border-amber-300/60 shadow-amber-500/20",
                        badge: "bg-amber-400 text-slate-950",
                        score: "text-amber-300",
                        icon: <Crown className="w-7 h-7 text-amber-300 fill-amber-300" />,
                      }
                    : rank === 2
                    ? {
                        card: "bg-gradient-to-b from-slate-300/20 via-slate-400/10 to-slate-900/80 border-slate-300/50 shadow-slate-400/15",
                        badge: "bg-slate-200 text-slate-950",
                        score: "text-slate-100",
                        icon: <Medal className="w-7 h-7 text-slate-200" />,
                      }
                    : {
                        card: "bg-gradient-to-b from-orange-400/20 via-amber-700/10 to-slate-900/80 border-orange-400/50 shadow-orange-500/15",
                        badge: "bg-orange-400 text-slate-950",
                        score: "text-orange-300",
                        icon: <Medal className="w-7 h-7 text-orange-300" />,
                      };

                return (
                  <div
                    key={entry.id}
                    className={`relative rounded-3xl border-2 p-6 shadow-2xl transition-all duration-500 ${
                      styles.card
                    } ${
                      isHighlighted
                        ? "ring-4 ring-cyan-300 scale-[1.02]"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between mb-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-black ${styles.badge}`}
                      >
                        {rank}위
                      </span>
                      {styles.icon}
                    </div>

                    <div className="text-2xl lg:text-3xl font-extrabold text-white truncate">
                      {entry.player_name}
                    </div>

                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span
                        className={`font-mono text-5xl lg:text-6xl font-black tabular-nums ${styles.score}`}
                      >
                        {entry.score}
                      </span>
                      <span className="text-lg font-bold text-slate-300">
                        회
                      </span>
                    </div>

                    <div className="mt-2 text-xs font-medium text-slate-400">
                      초당 {(entry.score / 10).toFixed(1)}회 클릭
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Ranks 4 to 10 */}
            {restScores.length > 0 && (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {restScores.map((entry, idx) => {
                  const rank = idx + 4;
                  const isHighlighted = highlightId === entry.id;

                  return (
                    <div
                      key={entry.id}
                      className={`flex items-center justify-between rounded-2xl bg-white/[0.06] border px-5 py-4 transition-all duration-500 ${
                        isHighlighted
                          ? "border-cyan-300 bg-cyan-400/15 ring-2 ring-cyan-300/60"
                          : "border-white/10"
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center font-mono text-xl font-black text-slate-200 shrink-0">
                          {rank}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xl lg:text-2xl font-bold text-white truncate">
                            {entry.player_name}
                          </div>
                          <div className="text-xs text-slate-400">
                            초당 {(entry.score / 10).toFixed(1)}회
                          </div>
                        </div>
                      </div>

                      <div className="flex items-baseline gap-1 shrink-0 ml-4">
                        <span className="font-mono text-3xl lg:text-4xl font-black tabular-nums text-cyan-300">
                          {entry.score}
                        </span>
                        <span className="text-sm font-bold text-slate-400">
                          회
                        </span>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="w-full max-w-7xl mx-auto pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>Supabase Realtime으로 새로고침 없이 자동 갱신됩니다.</span>
        {lastUpdated && <span>마지막 갱신: {lastUpdated}</span>}
      </footer>

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400 mb-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-extrabold text-white">
                기록을 모두 초기화할까요?
              </h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              현재 저장된 <strong className="text-white">10초 광클 배틀</strong>의
              모든 점수 기록({totalCount}건)이 영구 삭제됩니다. 다음 라운드를
              시작할 때 사용해 주세요.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                disabled={isResetting}
                className="rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => void handleResetScores()}
                disabled={isResetting}
                className="rounded-xl bg-rose-500 hover:bg-rose-600 px-5 py-2.5 text-sm font-bold text-white flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {isResetting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>초기화 중...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>전체 초기화</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
