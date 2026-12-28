/**
 * Short sound effects, shipped as Opus/WebM with an AAC/M4A fallback.
 *
 * The glob is deliberate: the code builds even before an asset pair has
 * been committed, and Vite picks the files up as soon as they land in
 * src/assets. Browsers choose WebM/Opus when they can decode it and
 * fall back to M4A/AAC otherwise (older iOS Safari).
 */

export type SoundName =
  | "doorbell"
  | "ThatsNiceForDaddy"
  | "HellYes"
  | "PierreFalls"
  | "PeteWeber"
  | "boo"
  | "click";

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

const sounds = new Map<SoundName, HTMLAudioElement>();
let primed = false;
// Sounds intentionally played while priming was still in flight.
// Priming must not pause those when its silent play resolves.
const intentionalPlays = new Set<SoundName>();

// Sound always starts on in a new session; the toggle is not remembered.
let muted = false;

export function setSoundsMuted(value: boolean) {
  muted = value;
  if (muted) {
    // Cut off anything already playing, Pete Weber included.
    for (const audio of sounds.values()) {
      audio.pause();
      audio.currentTime = 0;
    }
  }
}

function getSound(name: SoundName): HTMLAudioElement | null {
  const existing = sounds.get(name);
  if (existing) return existing;
  const url = pickSoundUrl(name);
  if (!url) return null;
  const audio = new Audio(url);
  audio.preload = "auto";
  sounds.set(name, audio);
  return audio;
}

/**
 * Browsers may block audio that was not unlocked by a user gesture.
 * Prime each effect silently on the first interaction so later
 * server-driven events can actually make noise for every player,
 * not just the person who clicked.
 */
function primeSounds() {
  if (primed) return;
  primed = true;
  const names: SoundName[] = [
    "doorbell",
    "ThatsNiceForDaddy",
    "HellYes",
    "PierreFalls",
    "PeteWeber",
    "boo",
    "click",
  ];
  for (const name of names) {
    const audio = getSound(name);
    if (!audio) continue;
    const volume = audio.volume;
    audio.volume = 0;
    void audio
      .play()
      .then(() => {
        if (intentionalPlays.has(name)) {
          // A real play (e.g. the GameStarted doorbell) started
          // while priming: restore volume and let it ring.
          audio.volume = volume;
          return;
        }
        audio.pause();
        audio.currentTime = 0;
        audio.volume = volume;
      })
      .catch(() => {
        audio.volume = volume;
      });
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", primeSounds, { once: true });
  window.addEventListener("keydown", primeSounds, { once: true });
}

export function playSound(name: SoundName) {
  if (muted) return;
  const audio = getSound(name);
  if (!audio) return;
  intentionalPlays.add(name);
  if (audio.volume === 0) audio.volume = 1;
  audio.currentTime = 0;
  void audio.play().catch(() => {
    // Autoplay policy or a missing asset: the game goes on silently.
  });
}

export function playDoorbell() {
  playSound("doorbell");
}
