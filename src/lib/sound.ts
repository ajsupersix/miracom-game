/**
 * 대시보드(프로젝터) 사운드 엔진. 사운드 관련 코드는 모두 이 파일에 모은다.
 *
 * - public/sounds/ 에 아래 SOUND_FILES 이름으로 파일을 넣으면 그 파일을 쓰고, 없으면 Web Audio로 합성한 소리를 쓴다.
 * - 브라우저 자동재생 제한 때문에 unlock()이 사용자 클릭 안에서 한 번 불려야 소리가 난다. 그 전의 호출은 무시된다.
 * - 대시보드 컴포넌트에서만 import 한다. (휴대폰 화면에서는 소리가 나지 않아야 한다.)
 */
import type { SoundSettings } from "./types";

/** 음원 교체 지점: 키 → public/sounds/ 안의 파일 이름 */
export const SOUND_FILES = {
  "bgm-lobby": "bgm-lobby.mp3", // 대기·준비·결과 후 잔잔한 연말 BGM (반복)
  "bgm-tense": "bgm-tense.mp3", // 7.77 스탑워치 진행 중 긴장감 BGM (반복)
  "tug-beat": "tug-beat.mp3", // 줄다리기 응원 북소리 비트 (반복, 막판엔 재생 속도를 높임)
  crowd: "crowd.mp3", // 접전 함성 (반복)
  drumroll: "drumroll.mp3", // 결과 발표 전 드럼롤 (반복)
  beep: "beep.mp3", // 3-2-1 카운트다운
  whistle: "whistle.mp3", // 시작·종료 호루라기
  tick: "tick.mp3", // 마지막 5초 째깍
  fanfare: "fanfare.mp3", // 팡파르
  applause: "applause.mp3", // 박수
  bonus: "bonus.mp3", // 응원 점수를 받을 때 짧은 효과음
  penalty: "penalty.mp3", // 응원 점수가 깎일 때 짧은 효과음
  "draw-tick": "draw-tick.mp3", // 릴레이 그림 퀴즈: 그리는 동안 째깍 BGM (반복)
  ding: "ding.mp3", // 릴레이 그림 퀴즈: 그리는 차례가 바뀔 때 "띵"
  correct: "correct.mp3", // 릴레이 그림 퀴즈: 정답
  wrong: "wrong.mp3", // 릴레이 그림 퀴즈: 오답·반칙
} as const;

export type SoundKey = keyof typeof SOUND_FILES;
export type BgmKey = "bgm-lobby" | "bgm-tense";
export type SfxKey =
  | "beep"
  | "whistle"
  | "tick"
  | "fanfare"
  | "applause"
  | "bonus"
  | "penalty"
  | "ding"
  | "correct"
  | "wrong";

const SOUND_DIR = "/sounds/";
/** 스테이지가 바뀔 때 이전 BGM이 사라지는 시간(초) */
const BGM_FADE_S = 1;
const BGM_LEVEL = 0.55;
const BEAT_FAST_RATE = 1.5;

// ── 상태 ──────────────────────────────────────────────────

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let bgmBus: GainNode | null = null;
let ready = false; // 켜기를 눌렀고 음원 확인까지 끝남
let unlocking: Promise<void> | null = null;
let settings: SoundSettings = { volume: 70, muted: false, bgm_off: false };
const buffers = new Map<SoundKey, AudioBuffer | null>(); // null = 파일 없음 → 합성음
const listeners = new Set<() => void>();

export const subscribeSound = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const isSoundReady = () => ready;

/** 반드시 클릭 같은 사용자 동작 안에서 호출한다. */
export function unlock() {
  unlocking ??= (async () => {
    const c = new AudioContext();
    const resumed = c.resume();
    ctx = c;
    master = c.createGain();
    master.connect(c.destination);
    bgmBus = c.createGain();
    bgmBus.connect(master);
    applySettings();
    await resumed;
    await Promise.all((Object.keys(SOUND_FILES) as SoundKey[]).map(loadBuffer));
    ready = true;
    listeners.forEach((l) => l());
    applyBgm();
  })().catch((error) => {
    unlocking = null;
    throw error;
  });
  return unlocking;
}

async function loadBuffer(key: SoundKey) {
  try {
    const res = await fetch(SOUND_DIR + SOUND_FILES[key]);
    // 없는 파일은 404이거나 HTML 오류 페이지로 돌아온다.
    if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) throw new Error("missing");
    buffers.set(key, await ctx!.decodeAudioData(await res.arrayBuffer()));
  } catch {
    buffers.set(key, null);
  }
}

export function setSettings(next: SoundSettings) {
  settings = next;
  applySettings();
}

function applySettings() {
  if (!ctx || !master || !bgmBus) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : (settings.volume / 100) ** 2, t, 0.03);
  bgmBus.gain.setTargetAtTime(settings.bgm_off ? 0 : BGM_LEVEL, t, 0.03);
}

// ── 합성 도구 ─────────────────────────────────────────────

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

type Tone = {
  type?: OscillatorType;
  freq: number;
  endFreq?: number;
  at: number;
  dur: number;
  gain?: number;
  attack?: number;
  lowpass?: number;
};

function tone(out: AudioNode, t: Tone) {
  const c = ctx!;
  const osc = c.createOscillator();
  osc.type = t.type ?? "sine";
  osc.frequency.setValueAtTime(t.freq, t.at);
  if (t.endFreq) osc.frequency.exponentialRampToValueAtTime(t.endFreq, t.at + t.dur);
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t.at);
  env.gain.linearRampToValueAtTime(t.gain ?? 0.3, t.at + (t.attack ?? 0.005));
  env.gain.exponentialRampToValueAtTime(0.0001, t.at + t.dur);
  if (t.lowpass) {
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = t.lowpass;
    osc.connect(filter).connect(env);
  } else {
    osc.connect(env);
  }
  env.connect(out);
  osc.start(t.at);
  osc.stop(t.at + t.dur + 0.05);
}

let whiteNoise: AudioBuffer | null = null;
function noise() {
  if (!whiteNoise) {
    const c = ctx!;
    whiteNoise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = whiteNoise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return whiteNoise;
}

function noiseHit(
  out: AudioNode,
  o: { at: number; dur: number; gain: number; filter: BiquadFilterType; freq: number; q?: number },
) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noise();
  const filter = c.createBiquadFilter();
  filter.type = o.filter;
  filter.frequency.value = o.freq;
  filter.Q.value = o.q ?? 1;
  const env = c.createGain();
  env.gain.setValueAtTime(o.gain, o.at);
  env.gain.exponentialRampToValueAtTime(0.0001, o.at + o.dur);
  src.connect(filter).connect(env).connect(out);
  src.start(o.at, Math.random() * 1.5);
  src.stop(o.at + o.dur + 0.02);
}

/** 박자 스케줄러. step이 돌려주는 값(초)만큼 뒤에 다음 박을 예약한다. */
function scheduler(step: (at: number, index: number) => number) {
  const c = ctx!;
  let next = c.currentTime + 0.05;
  let index = 0;
  const pump = () => {
    while (next < c.currentTime + 0.3) next += step(next, index++);
  };
  pump();
  const id = setInterval(pump, 80);
  return () => clearInterval(id);
}

// ── 레이어(반복 재생): BGM, 비트, 함성, 드럼롤 ─────────────

type Layer = { gain: GainNode; src: AudioBufferSourceNode | null; stop: () => void };

/** 음원 파일이 있으면 반복 재생하고, 없으면 synth가 합성음을 만든다. */
function startLayer(o: {
  key: SoundKey;
  level: number;
  ramp: number;
  out?: AudioNode;
  synth: (out: GainNode) => () => void;
}): Layer {
  const c = ctx!;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0, c.currentTime);
  gain.gain.linearRampToValueAtTime(o.level, c.currentTime + o.ramp);
  gain.connect(o.out ?? master!);
  const buf = buffers.get(o.key);
  if (buf) {
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(gain);
    src.start();
    return { gain, src, stop: () => src.stop() };
  }
  return { gain, src: null, stop: o.synth(gain) };
}

function endLayer(layer: Layer, fadeS: number) {
  const param = layer.gain.gain;
  const t = ctx!.currentTime;
  param.cancelScheduledValues(t);
  param.setValueAtTime(param.value, t);
  param.linearRampToValueAtTime(0, t + fadeS);
  setTimeout(() => {
    layer.stop();
    layer.gain.disconnect();
  }, fadeS * 1000 + 100);
}

// ── BGM ───────────────────────────────────────────────────

let desiredBgm: BgmKey | null = null;
let shownBgm: BgmKey | null = null; // 재생 중이거나 곧 시작할 BGM
let playingBgm: Layer | null = null;
let bgmToken = 0;

/** BGM을 바꾼다. 이전 BGM은 1초 동안 줄어든 뒤 멈추고, 그 다음에 새 BGM이 시작된다. null이면 BGM만 끈다. */
export function playBgm(key: BgmKey | null) {
  desiredBgm = key;
  applyBgm();
}

function applyBgm() {
  if (!ready || desiredBgm === shownBgm) return;
  const key = desiredBgm;
  shownBgm = key;
  const token = ++bgmToken;
  const old = playingBgm;
  playingBgm = null;
  if (old) endLayer(old, BGM_FADE_S);
  if (!key) return;
  const start = () => {
    // 그 사이에 또 바뀌었으면 시작하지 않는다.
    if (token === bgmToken) playingBgm = startLayer({ key, level: 1, ramp: 0.4, out: bgmBus!, synth: BGM_SYNTH[key] });
  };
  if (old) setTimeout(start, BGM_FADE_S * 1000);
  else start();
}

function bell(out: AudioNode, freq: number, at: number, gain: number) {
  tone(out, { freq, at, dur: 1.4, gain, attack: 0.004 });
  tone(out, { freq: freq * 2.76, at, dur: 0.5, gain: gain * 0.25, attack: 0.002 });
}

const LOBBY_CHORDS = [
  [60, 64, 67, 72], // C
  [57, 60, 64, 69], // Am
  [53, 57, 60, 65], // F
  [55, 59, 62, 67], // G
];
const LOBBY_PATTERN = [0, 1, 2, 3, 2, 1, 2, 1];

const BGM_SYNTH: Record<BgmKey, (out: GainNode) => () => void> = {
  // 오르골 같은 아르페지오 + 낮은 패드
  "bgm-lobby": (out) =>
    scheduler((at, i) => {
      const chord = LOBBY_CHORDS[Math.floor(i / 8) % 4];
      const pos = i % 8;
      bell(out, midi(chord[LOBBY_PATTERN[pos]]), at, 0.11);
      if (pos === 0) {
        tone(out, { freq: midi(chord[0] - 12), at, dur: 3.0, gain: 0.14, attack: 0.08, type: "triangle" });
        tone(out, { freq: midi(chord[1]), at, dur: 3.0, gain: 0.05, attack: 0.3, type: "triangle" });
        tone(out, { freq: midi(chord[2]), at, dur: 3.0, gain: 0.05, attack: 0.3, type: "triangle" });
      }
      return 0.36;
    }),
  // 낮은 맥박 + 불안한 반음 + 날카로운 점
  "bgm-tense": (out) => {
    const bass = [33, 33, 33, 33, 33, 33, 34, 33];
    return scheduler((at, i) => {
      const pos = i % 8;
      tone(out, { type: "sawtooth", freq: midi(bass[pos]), at, dur: 0.17, gain: 0.3, lowpass: 480 });
      if (pos % 4 === 2) tone(out, { type: "triangle", freq: midi(76), at, dur: 0.3, gain: 0.06 });
      if (i % 16 === 8) {
        tone(out, { type: "sawtooth", freq: midi(57), at, dur: 0.6, gain: 0.07, lowpass: 1100 });
        tone(out, { type: "sawtooth", freq: midi(63), at, dur: 0.6, gain: 0.07, lowpass: 1100 });
      }
      return 0.125;
    });
  },
};

// ── 줄다리기 비트·함성, 드럼롤 ─────────────────────────────

let beat: Layer | null = null;
let beatFast = false;
let crowd: Layer | null = null;
let roll: Layer | null = null;
let ticking: Layer | null = null;

function drum(out: AudioNode, at: number, accent: boolean) {
  tone(out, { freq: 150, endFreq: 48, at, dur: 0.24, gain: accent ? 1 : 0.8 });
  tone(out, { type: "triangle", freq: 260, endFreq: 100, at, dur: 0.12, gain: 0.35 });
  noiseHit(out, { at, dur: 0.07, gain: accent ? 0.35 : 0.2, filter: "lowpass", freq: 500 });
}

/** "둥 둥 둥둥둥": 8칸 중 0·2·4·5·6번째 */
const BEAT_SLOTS = new Set([0, 2, 4, 5, 6]);

/** 줄다리기 응원 북소리를 시작한다. 이미 켜져 있으면 아무것도 하지 않는다. */
export function startBeat() {
  if (!ready || beat) return;
  beat = startLayer({
    key: "tug-beat",
    level: 0.9,
    ramp: 0.02,
    synth: (out) =>
      scheduler((at, i) => {
        const slot = i % 8;
        if (BEAT_SLOTS.has(slot)) drum(out, at, slot === 0);
        return beatFast ? 0.12 : 0.2;
      }),
  });
  if (beat.src) beat.src.playbackRate.value = beatFast ? BEAT_FAST_RATE : 1;
}

export function stopBeat() {
  if (beat) endLayer(beat, 0.15);
  beat = null;
}

/** 릴레이 그림 퀴즈: 그리는 동안 째깍거리는 BGM. 이미 켜져 있으면 아무것도 하지 않는다. */
export function startTicking() {
  if (!ready || ticking) return;
  ticking = startLayer({
    key: "draw-tick",
    level: 0.5,
    ramp: 0.1,
    synth: (out) =>
      scheduler((at, i) => {
        // 똑 딱 똑 딱: 강약을 번갈아 준다.
        tone(out, { freq: i % 2 ? 1500 : 2000, at, dur: 0.04, gain: i % 2 ? 0.2 : 0.3, attack: 0.001 });
        return 0.5;
      }),
  });
}

export function stopTicking() {
  if (ticking) endLayer(ticking, 0.2);
  ticking = null;
}

/** 비트를 빠르게(막판) 또는 보통 속도로 */
export function setBeatFast(fast: boolean) {
  beatFast = fast;
  beat?.src?.playbackRate.setTargetAtTime(fast ? BEAT_FAST_RATE : 1, ctx!.currentTime, 0.1);
}

/** 접전 함성을 비트 위에 얹거나 뺀다. */
export function setCrowd(on: boolean) {
  if (!ready) return;
  if (on && !crowd) {
    crowd = startLayer({
      key: "crowd",
      level: 0.7,
      ramp: 0.5,
      synth: (out) => {
        const c = ctx!;
        const src = c.createBufferSource();
        src.buffer = noise();
        src.loop = true;
        const amp = c.createGain();
        amp.gain.value = 0.6;
        // 2Hz 안팎으로 일렁여 사람들이 소리치는 느낌을 낸다.
        const lfo = c.createOscillator();
        lfo.frequency.value = 2.2;
        const depth = c.createGain();
        depth.gain.value = 0.3;
        lfo.connect(depth).connect(amp.gain);
        for (const [freq, level] of [
          [700, 0.9],
          [1900, 0.5],
        ]) {
          const band = c.createBiquadFilter();
          band.type = "bandpass";
          band.frequency.value = freq;
          band.Q.value = 0.7;
          const g = c.createGain();
          g.gain.value = level;
          src.connect(band).connect(g).connect(amp);
        }
        amp.connect(out);
        src.start();
        lfo.start();
        return () => {
          src.stop();
          lfo.stop();
        };
      },
    });
  } else if (!on && crowd) {
    endLayer(crowd, 0.5);
    crowd = null;
  }
}

/** 결과 발표 전 드럼롤. 켜 두면 점점 커지면서 계속된다. */
export function setRoll(on: boolean) {
  if (!ready) return;
  if (on && !roll) {
    roll = startLayer({
      key: "drumroll",
      level: 1,
      ramp: 3,
      synth: (out) =>
        scheduler((at) => {
          noiseHit(out, { at, dur: 0.06, gain: 0.3 * (0.6 + Math.random() * 0.4), filter: "highpass", freq: 1500 });
          tone(out, { type: "triangle", freq: 200, endFreq: 140, at, dur: 0.05, gain: 0.12 });
          return 0.045;
        }),
    });
  } else if (!on && roll) {
    endLayer(roll, 0.3);
    roll = null;
  }
}

// ── 효과음 ────────────────────────────────────────────────

let applauseBuf: AudioBuffer | null = null;

function whistleBlast(out: AudioNode, at: number, dur: number) {
  const c = ctx!;
  const osc = c.createOscillator();
  osc.frequency.value = 2900;
  const lfo = c.createOscillator();
  lfo.frequency.value = 30;
  const depth = c.createGain();
  depth.gain.value = 140;
  lfo.connect(depth).connect(osc.frequency);
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(0.35, at + 0.02);
  env.gain.setValueAtTime(0.35, at + dur - 0.04);
  env.gain.linearRampToValueAtTime(0.0001, at + dur);
  osc.connect(env).connect(out);
  osc.start(at);
  lfo.start(at);
  osc.stop(at + dur + 0.02);
  lfo.stop(at + dur + 0.02);
  noiseHit(out, { at, dur, gain: 0.05, filter: "highpass", freq: 3500 });
}

const SFX_SYNTH: Record<SfxKey, (out: AudioNode, at: number) => void> = {
  // 맑은 종소리 한 번
  ding: (out, at) => {
    bell(out, midi(88), at, 0.3);
    tone(out, { type: "triangle", freq: midi(76), at, dur: 0.5, gain: 0.08, attack: 0.01 });
  },
  // 정답: 올라가는 세 음
  correct: (out, at) => {
    [72, 76, 79, 84].forEach((note, i) => bell(out, midi(note + 12), at + i * 0.1, 0.22));
  },
  // 오답: 낮게 내려가는 "부-부"
  wrong: (out, at) => {
    tone(out, { type: "sawtooth", freq: midi(52), at, dur: 0.25, gain: 0.25, lowpass: 900 });
    tone(out, { type: "sawtooth", freq: midi(47), at: at + 0.3, dur: 0.45, gain: 0.25, lowpass: 800 });
  },
  beep: (out, at) => tone(out, { type: "square", freq: 880, at, dur: 0.18, gain: 0.2, attack: 0.003, lowpass: 3000 }),
  tick: (out, at) => {
    tone(out, { freq: 1800, at, dur: 0.05, gain: 0.35, attack: 0.001 });
    noiseHit(out, { at, dur: 0.02, gain: 0.15, filter: "highpass", freq: 3000 });
  },
  whistle: (out, at) => {
    whistleBlast(out, at, 0.22);
    whistleBlast(out, at + 0.3, 0.6);
  },
  // 반짝이며 올라가는 짧은 종소리
  bonus: (out, at) => {
    [84, 88, 91, 96].forEach((note, i) => bell(out, midi(note), at + i * 0.09, 0.16));
    tone(out, { freq: midi(72), at, dur: 0.6, gain: 0.08, attack: 0.05, type: "triangle" });
  },
  // 아쉬운 두 음이 내려가는 소리
  penalty: (out, at) => {
    tone(out, { type: "triangle", freq: midi(64), at, dur: 0.28, gain: 0.3, lowpass: 1400 });
    tone(out, { type: "triangle", freq: midi(57), at: at + 0.22, dur: 0.5, gain: 0.3, lowpass: 1000 });
  },
  fanfare: (out, at) => {
    const brass = (freq: number, start: number, dur: number, gain: number) =>
      tone(out, { type: "sawtooth", freq, at: at + start, dur, gain, attack: 0.02, lowpass: 2400 });
    brass(523.25, 0, 0.16, 0.2); // C5
    brass(659.25, 0.15, 0.16, 0.2); // E5
    brass(783.99, 0.3, 0.16, 0.2); // G5
    brass(1046.5, 0.45, 1.3, 0.22); // C6
    brass(783.99, 0.45, 1.3, 0.12);
    brass(659.25, 0.45, 1.3, 0.12);
    brass(523.25, 0.45, 1.3, 0.12);
  },
  applause: (out, at) => {
    const c = ctx!;
    if (!applauseBuf) {
      const seconds = 3.2;
      applauseBuf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
      const data = applauseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const env = Math.sin((Math.PI * i) / data.length) ** 0.6;
        data[i] = (Math.random() < 0.03 ? 1 : 0.12) * (Math.random() * 2 - 1) * env;
      }
    }
    const src = c.createBufferSource();
    src.buffer = applauseBuf;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2400;
    band.Q.value = 0.5;
    const g = c.createGain();
    g.gain.value = 1.6;
    src.connect(band).connect(g).connect(out);
    src.start(at);
  },
};

export function playSfx(key: SfxKey) {
  if (!ready || !ctx || !master) return;
  const buf = buffers.get(key);
  if (buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(master);
    src.start();
  } else {
    SFX_SYNTH[key](master, ctx.currentTime + 0.01);
  }
}

/** 대시보드를 떠날 때: 반복 재생을 모두 멈춘다. */
export function silenceAll() {
  playBgm(null);
  stopBeat();
  stopTicking();
  setCrowd(false);
  setRoll(false);
}
