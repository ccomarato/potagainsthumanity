/**
 * Short sound effects, shipped as Opus/WebM with an AAC/M4A fallback.
 *
 * The glob is deliberate: the code builds even before an asset pair has
 * been committed, and Vite picks the files up as soon as they land in
 * src/assets. Browsers choose WebM/Opus when they can decode it and
 * fall back to M4A/AAC otherwise (older iOS Safari).
 */

const doorbellUrls = import.meta.glob<string>("./assets/doorbell.{webm,m4a}", {
  eager: true,
  query: "?url",
  import: "default",
});

function pickDoorbellUrl(): string | null {
  const webm = doorbellUrls["./assets/doorbell.webm"];
  const m4a = doorbellUrls["./assets/doorbell.m4a"];
  if (webm && m4a) {
    const probe = document.createElement("audio");
    return probe.canPlayType('audio/webm; codecs="opus"') ? webm : m4a;
  }
  return webm ?? m4a ?? null;
}

let doorbell: HTMLAudioElement | null = null;
let primed = false;

function getDoorbell(): HTMLAudioElement | null {
  const url = pickDoorbellUrl();
  if (!url) return null;
  if (!doorbell) {
    doorbell = new Audio(url);
    doorbell.preload = "auto";
  }
  return doorbell;
}

/**
 * Browsers may block audio that was not unlocked by a user gesture.
 * Prime the element silently on the first interaction so the later
 * server-driven GameStarted event can actually make noise for every
 * player, not just the owner who clicked Start.
 */
function primeDoorbell() {
  if (primed) return;
  primed = true;
  const audio = getDoorbell();
  if (!audio) return;
  const volume = audio.volume;
  audio.volume = 0;
  void audio
    .play()
    .then(() => {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = volume;
    })
    .catch(() => {
      audio.volume = volume;
    });
}

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", primeDoorbell, { once: true });
  window.addEventListener("keydown", primeDoorbell, { once: true });
}

export function playDoorbell() {
  const audio = getDoorbell();
  if (!audio) return;
  audio.currentTime = 0;
  void audio.play().catch(() => {
    // Autoplay policy or a missing asset: the game goes on silently.
  });
}
