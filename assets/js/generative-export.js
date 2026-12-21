/* Render an independent continuous arrangement without blocking the page. */
importScripts("generative-engine.js" + self.location.search);

self.addEventListener("message", ({ data }) => {
  try {
    const { config, seed, minutes, samples } = data;
    const engine = self.GenerativeMusic;
    const sampleRate = 44100;
    const framesPerBar = Math.round((sampleRate * 240) / config.tempo);
    const bars = Math.max(2, Math.floor((minutes * 60 * sampleRate) / framesPerBar));
    const composer = engine.createComposer(config, seed);
    const room = engine.createRoom(sampleRate);
    for (let i = 0; i < bars; i++) {
      const measure = composer.next(config, i === bars - 1 ? "end" : "play");
      const { left, right } = engine.renderBar(measure, sampleRate, config.tempo, room, samples);
      const buffer = new ArrayBuffer(framesPerBar * 4);
      const view = new DataView(buffer);
      for (let frame = 0; frame < framesPerBar; frame++) {
        const fade = i === 0 ? Math.min(1, frame / (sampleRate * 0.25)) : 1;
        const l = Math.round(Math.max(-1, Math.min(1, left[frame] * config.volume * fade)) * 32767);
        const r = Math.round(Math.max(-1, Math.min(1, right[frame] * config.volume * fade)) * 32767);
        view.setInt16(frame * 4, l, true);
        view.setInt16(frame * 4 + 2, r, true);
      }
      self.postMessage({ type: "chunk", buffer, percent: ((i + 1) / bars) * 100 }, [buffer]);
    }
    self.postMessage({ type: "done", frames: bars * framesPerBar, sampleRate });
  } catch {
    self.postMessage({ type: "error" });
  }
});
