/**
 * Short sound effects, shipped as Opus/WebM with an AAC/M4A fallback.
 *
 * Playback goes through WebAudio: each effect is fetched and decoded
 * to a buffer once, then played through a fresh buffer source. This
 * replaces the old shared-<audio>-element priming, which could
 * swallow the game-start doorbell (the first sound of a session,
 * fired closest to the priming tap) even though later sounds worked.
 *
 * The glob is deliberate: the code builds even before an asset pair
 * has been committed, and Vite picks the files up as soon as they
 * land in src/assets. Browsers choose WebM/Opus when they can decode
 * it and fall back to M4A/AAC otherwise (older iOS Safari).
 */

export type SoundName =
  | "doorbell"
  | "ThatsNiceForDaddy"
  | "HellYes"
  | "PierreFalls"
  | "PeteWeber"
  | "boo"
  | "click";

const SOUND_NAMES: SoundName[] = [
  "doorbell",
  "ThatsNiceForDaddy",
  "HellYes",
  "PierreFalls",
  "PeteWeber",
  "boo",
  "click",
];

const soundUrls = import.meta.glob<string>("./assets/*.{webm,m4a}", {
  eager: true,
  query: "?url",
  import: "default",
});

function pickSoundUrl(name: SoundName): string | null {
  const webm = soundUrls[`./assets/${name}.webm`];
  const m4a = soundUrls[`./assets/${name}.m4a`];
  if (webm && m4a) {
    const probe = document.createElement("audio");
    return probe.canPlayType('audio/webm; codecs="opus"') ? webm : m4a;
  }
  return webm ?? m4a ?? null;
}

// Sound always starts on in a new session; the toggle is not remembered.
let muted = false;

let context: AudioContext | null = null;
const buffers = new Map<SoundName, Promise<AudioBuffer | null>>();
const activeSources = new Set<AudioBufferSourceNode>();

function audioContext(): AudioContext | null {
  if (context) return context;
  const Ctor =
    window.AudioContext ??
    (window as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  return context;
}

function loadBuffer(name: SoundName): Promise<AudioBuffer | null> {
  const existing = buffers.get(name);
  if (existing) return existing;
  const ctx = audioContext();
  const url = pickSoundUrl(name);
  if (!ctx || !url) return Promise.resolve(null);
  const loading = fetch(url)
    .then((response) => response.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .catch(() => null);
  buffers.set(name, loading);
  return loading;
}

/**
 * Browsers block audio that was not unlocked by a user gesture.
 * Create/resume the context on the first interaction and decode
 * every effect up front, so server-driven events (the GameStarted
 * doorbell above all) can make noise for every player, not just
 * the person who clicked.
 */
function unlockSounds() {
  const ctx = audioContext();
  if (!ctx) return;
  void ctx.resume().catch(() => undefined);
  for (const name of SOUND_NAMES) void loadBuffer(name);
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", unlockSounds);
  window.addEventListener("keydown", unlockSounds);
}

export function setSoundsMuted(value: boolean) {
  muted = value;
  if (muted) {
    // Cut off anything already playing, Pete Weber included.
    for (const source of activeSources) {
      try {
        source.stop();
      } catch {
        // Already ended.
      }
    }
    activeSources.clear();
  }
}

export function playSound(name: SoundName) {
  if (muted) return;
  const ctx = audioContext();
  if (!ctx) return;
  void ctx.resume().catch(() => undefined);
  void loadBuffer(name).then((buffer) => {
    if (!buffer || muted) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    activeSources.add(source);
    source.onended = () => activeSources.delete(source);
    source.start();
  });
}

export function playDoorbell() {
  playSound("doorbell");
}
