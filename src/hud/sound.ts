let audio: AudioContext | undefined;
export function clickTone(volume: number) {
  if (!volume || !window.AudioContext) return;
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  const osc = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime;
  osc.frequency.setValueAtTime(960, now);
  osc.frequency.exponentialRampToValueAtTime(540, now + 0.045);
  gain.gain.setValueAtTime(volume * 0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(now + 0.075);
}
