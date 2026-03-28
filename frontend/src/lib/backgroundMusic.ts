const LS_MUSIC_MUTED = "justsu_music_muted";

const audio = new Audio("/bgm.mp3");
audio.loop = true;
audio.volume = 0.3;

const savedMuted = localStorage.getItem(LS_MUSIC_MUTED);
if (savedMuted === "true") {
  audio.muted = true;
}

let started = false;

export function startMusic() {
  if (started) return;
  started = true;
  audio.currentTime = 6;
  audio.play().catch(() => {
    // Autoplay blocked — retry on first user interaction
    started = false;
    const resume = () => {
      if (!started) {
        started = true;
        audio.currentTime = 6;
        audio.play().catch(() => {});
      }
      document.removeEventListener("click", resume);
      document.removeEventListener("keydown", resume);
    };
    document.addEventListener("click", resume);
    document.addEventListener("keydown", resume);
  });
}

export function toggleMute(): boolean {
  audio.muted = !audio.muted;
  localStorage.setItem(LS_MUSIC_MUTED, String(audio.muted));
  return audio.muted;
}

export function isMuted(): boolean {
  return audio.muted;
}
