/* Keep the same guitar take sequence, voice cursors, delays and reverb across all chunks of the export. */
importScripts("generative-engine.js" + self.location.search);

self.addEventListener("message", ({ data }) => {
  try {
    const { config, seed, seconds, samples } = data;
    const engine = self.GenerativeMusic;
    const sampleRate = 44100;
    const plan = engine.planEnding(seconds, sampleRate, config.tempo);
    const bars = plan.count + 1;
    const composer = engine.createComposer(config, seed);
    const room = engine.createRoom(sampleRate);
    let frames = 0;
    for (let i = 0; i < bars; i++) {
      const measure = composer.next(config, i === bars - 1 ? "end" : "play");
      if (measure.final) measure.frames = plan.last;
      const { left, right } = engine.renderBar(measure, sampleRate, config.tempo, room, samples);
      frames += left.length;
      const buffer = new ArrayBuffer(left.length * 4);
      const view = new DataView(buffer);
      for (let frame = 0; frame < left.length; frame++) {
        const fade = i === 0 ? Math.min(1, frame / (sampleRate * 0.008)) : 1;
        const l = Math.round(Math.max(-1, Math.min(1, left[frame] * config.volume * fade)) * 32767);
        const r = Math.round(Math.max(-1, Math.min(1, right[frame] * config.volume * fade)) * 32767);
        view.setInt16(frame * 4, l, true);
        view.setInt16(frame * 4 + 2, r, true);
      }
      self.postMessage({ type: "chunk", buffer, percent: ((i + 1) / bars) * 100 }, [buffer]);
    }
    self.postMessage({ type: "done", frames, sampleRate });
  } catch {
    self.postMessage({ type: "error" });
  }
});
