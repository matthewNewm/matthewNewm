/* Same-origin recordings decoded once per instrument and reused in the export worker. */
(() => {
  const notes = {
    guitar: [64, 67, 71, 72, 74, 77, 80],
    horn: [50, 53, 57, 60, 74],
    harp: [62, 65, 69, 72, 76, 79],
    timpani: [41, 47, 49, 52],
    piano: [36, 42, 48, 54, 60, 66, 72, 78, 84],
    strings: [55, 59, 66, 72, 76, 79, 83],
    cello: [36, 40, 43, 50, 57, 60],
    flute: [60, 64, 69, 72, 76, 81, 84],
    cymbal: [0, 1],
    upright: [36, 40, 45, 52],
  };
  const required = {
    cinematic: ["strings", "cello", "timpani"],
    worship: ["piano", "cymbal"],
    ambient: ["piano", "cymbal"],
    orchestral: ["strings", "cello", "cymbal"],
    acoustic: ["piano", "upright", "cymbal"],
    jazz: ["piano", "upright", "cymbal"],
    electronic: [],
  };
  const cache = new Map();

  async function decode(voice, note, context, take = "") {
    const response = await fetch(`/assets/audio/generative/${voice}-${note}${take}.mp3`);
    if (!response.ok) throw new Error(`Unable to load ${voice}`);
    const pcm = await context.decodeAudioData(await response.arrayBuffer());
    // No event lasts longer than a slow bar plus release, including downward repitch.
    const end = Math.ceil(pcm.sampleRate * 6.5);
    const left = pcm.getChannelData(0).slice(0, end);
    const right = pcm.numberOfChannels > 1 ? pcm.getChannelData(1).slice(0, end) : null;
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
      peak = Math.max(peak, Math.abs(left[i]), right ? Math.abs(right[i]) : 0);
    }
    let gain = 0.82 / Math.max(0.08, peak);
    if (voice === "guitar") {
      // Match the body of each take without flattening its attack or natural decay.
      const count = Math.min(left.length, Math.round(pcm.sampleRate * 0.45));
      let power = 0;
      for (let i = 0; i < count; i++) power += left[i] ** 2;
      const rms = Math.sqrt(power / count);
      gain *= Math.pow(0.217 / Math.max(0.01, gain * rms), 0.8);
    }
    for (let i = 0; i < left.length; i++) {
      left[i] *= gain;
      if (right) right[i] *= gain;
    }
    return { note, rate: pcm.sampleRate, left, right };
  }

  async function load(style, context, lead = globalThis.GenerativeMusic.defaultLead(style)) {
    if (!required[style]) throw new Error("Unsupported arrangement");
    const voices = [...new Set([...required[style], ...(notes[lead] ? [lead] : [])])];
    await Promise.all(
      voices.map((voice) => {
        if (!cache.has(voice)) {
          const recordings = notes[voice].flatMap((note) =>
            voice === "guitar" ? [decode(voice, note, context, "-1"), decode(voice, note, context, "-2")] : [decode(voice, note, context)]
          );
          const promise = Promise.all(recordings).catch((error) => {
            cache.delete(voice);
            throw error;
          });
          cache.set(voice, promise);
        }
        return cache.get(voice);
      })
    );
    return Object.fromEntries(await Promise.all(voices.map(async (voice) => [voice, await cache.get(voice)])));
  }

  globalThis.GenerativeSamples = { load };
})();
