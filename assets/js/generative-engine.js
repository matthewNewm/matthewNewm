/* Seeded composition and recorded-sample rendering, shared by live playback and WAV export. */
(() => {
  const styles = {
    ambient: { name: "Piano", bpm: 76, voices: ["Soft cymbal", "Low piano", "Piano accompaniment", "Piano melody"] },
    orchestral: { name: "Orchestral", bpm: 82, voices: ["Soft cymbal", "Cellos", "Violin section", "Flute"] },
    acoustic: { name: "Acoustic", bpm: 106, voices: ["Brushes", "Upright bass", "Piano", "Plucked guitar"] },
    jazz: { name: "Jazz", bpm: 112, voices: ["Brush kit", "Walking bass", "Jazz piano", "Sax"] },
    electronic: { name: "Electronic", bpm: 122, voices: ["Electronic drums", "Synth bass", "Synth chords", "Synth lead"] },
  };
  const names = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  const major = [0, 2, 4, 5, 7, 9, 11];
  const minor = [0, 2, 3, 5, 7, 8, 10];
  const progressions = {
    major: [
      [0, 3, 5, 4],
      [5, 3, 0, 4],
      [0, 4, 3, 4],
      [0, 2, 3, 4],
      [3, 0, 1, 4],
      [1, 4, 0, 0],
      [0, 5, 1, 4],
      [5, 2, 3, 4],
    ],
    minor: [
      [0, 5, 2, 6],
      [0, 3, 5, 4],
      [5, 6, 0, 0],
      [0, 2, 3, 4],
      [3, 0, 5, 4],
      [0, 6, 5, 4],
      [5, 3, 0, 4],
      [2, 6, 5, 4],
    ],
    jazz: [
      [1, 4, 0, 5],
      [0, 5, 1, 4],
      [3, 2, 1, 4],
      [1, 4, 0, 0],
      [0, 3, 1, 4],
      [5, 1, 4, 0],
    ],
  };

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const mod = (x, n) => ((x % n) + n) % n;
  function randomGenerator(seed) {
    let state = seed >>> 0 || 2463534242;
    return () => {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return (state >>> 0) / 4294967296;
    };
  }

  function keyName(key) {
    return `${names[key % 12]} ${key >= 12 ? "minor" : "major"}`;
  }

  function createComposer(config, seed) {
    const random = randomGenerator(seed);
    const style = config.style;
    const root = config.key % 12;
    const isMinor = config.key >= 12;
    const scale = isMinor ? minor : major;
    const pick = (items) => items[Math.floor(random() * items.length)];
    const degreeNote = (degree, base) => base + root + scale[mod(degree, 7)] + 12 * Math.floor(degree / 7);
    const range = (note, low, high) => {
      while (note < low) note += 12;
      while (note > high) note -= 12;
      return note;
    };
    let bar = 0;
    let progression = [];
    let motif = [0, 2, 4, 2];
    let phrase = "Opening";
    let oldVoicing = [];
    let previousMelody = null;

    function chordNotes(degree) {
      const chord = [0, 2, 4].map((step) => degreeNote(degree + step, 60));
      if (isMinor && degree === 4) chord[1] = chord[0] + 4;
      if (style === "jazz" || style === "ambient") chord.push(degreeNote(degree + 6, 60));
      return chord;
    }

    function voiceChord(degree) {
      const raw = chordNotes(degree);
      const candidates = raw.map((note) => range(note, 55, 78)).sort((a, b) => a - b);
      if (oldVoicing.length === candidates.length) {
        const options = [candidates];
        for (let i = 1; i < candidates.length; i++) {
          const inverted = [...candidates.slice(i), ...candidates.slice(0, i).map((note) => note + 12)].sort((a, b) => a - b);
          if (inverted[inverted.length - 1] <= 83) options.push(inverted);
        }
        const distance = (option) => option.reduce((total, note, i) => total + Math.abs(note - oldVoicing[i]), 0);
        options.sort((a, b) => distance(a) - distance(b));
        oldVoicing = options[0];
      } else {
        oldVoicing = candidates;
      }
      return oldVoicing;
    }

    function chordName(degree) {
      const chord = chordNotes(degree);
      const third = chord[1] - chord[0];
      const fifth = chord[2] - chord[0];
      let quality = fifth === 6 ? "dim" : third === 3 ? "m" : "";
      if (chord.length === 4 && fifth !== 6) quality += chord[3] - chord[0] === 11 ? "maj7" : "7";
      return names[mod(chord[0], 12)] + quality;
    }

    function next(settings, mode = "play") {
      const index = bar++;
      const final = mode === "end";
      const standby = mode === "standby";
      const energy = standby ? settings.energy * 0.24 : settings.energy;
      const variation = settings.variation;
      if (index % 4 === 0 || !progression.length) {
        const pool = style === "jazz" && !isMinor ? progressions.jazz : isMinor ? progressions.minor : progressions.major;
        const available = pool.filter((candidate) => candidate !== progression);
        progression = pick(available);
        if (index === 0) phrase = "Opening";
        else {
          const forms = energy > 0.58 ? ["Pulse", "Full arrangement", "Variation", "Breakdown"] : ["Spacious", "Pulse", "Variation", "Breakdown"];
          phrase = pick(forms.filter((form) => form !== phrase));
        }
        if (index === 0 || random() < 0.35 + variation * 0.65) {
          motif = Array.from({ length: 4 }, () => pick([0, 1, 2, 3, 4, 5, 6]));
          motif[0] = pick([0, 2, 4]);
        }
      }
      const degree = final ? 0 : progression[index % 4];
      const chord = voiceChord(degree);
      const bass = range(degreeNote(degree, 36), 34, 48);
      const texture = final ? 0.5 : standby ? 0.25 : phrase === "Breakdown" ? 0.45 : phrase === "Full arrangement" ? 1 : 0.68 + energy * 0.25;
      const events = [];
      const enabled = settings.layers;
      const add = (layer, voice, note, at, duration, amplitude, pan = 0) => {
        if (!enabled[layer] || at >= 4 || duration <= 0) return;
        const offset = final ? at : clamp(at + (random() - 0.5) * 0.045, 0, 3.99);
        events.push({ voice, note, at: offset, duration: Math.min(duration, 4 - offset), amplitude, pan });
      };
      const velocity = (base) => base * (0.84 + random() * 0.28);
      const melodyNote = (i, strong) => {
        const raw = strong ? [0, 2, 4][mod(motif[0], 3)] : motif[mod(i + index, motif.length)];
        let note = range(degreeNote(degree + raw, 72), 65, 83);
        if (previousMelody !== null) {
          if (note - previousMelody > 7 && note - 12 >= 65) note -= 12;
          if (previousMelody - note > 7 && note + 12 <= 83) note += 12;
        }
        previousMelody = note;
        return note;
      };

      if (final) {
        const harmonyVoice = style === "orchestral" ? "strings" : style === "electronic" ? "synth" : "piano";
        const melodyVoice = style === "orchestral" ? "flute" : style === "jazz" ? "reed" : style === "electronic" ? "lead" : "piano";
        const bassVoice = style === "orchestral" ? "cello" : style === "ambient" ? "piano" : style === "electronic" ? "synth" : "upright";
        chord.forEach((note, i) => add("harmony", harmonyVoice, note, i * 0.016, 3.7, style === "electronic" ? 0.036 : 0.12, i % 2 ? 0.2 : -0.2));
        add("bass", bassVoice, bass, 0, 3.65, style === "electronic" ? 0.085 : 0.16, -0.12);
        add("melody", melodyVoice, range(degreeNote(0, 72), 65, 83), 0.65, 2.8, style === "electronic" || style === "jazz" ? 0.055 : 0.14, 0.16);
      } else if (style === "ambient") {
        // A quiet pianist: grounded left hand, broken chords and a recurring melodic idea.
        const low = range(bass, 36, 48);
        const beats = standby ? [0] : [0, 2];
        beats.forEach((at, i) => add("bass", "piano", i ? low + 7 : low, at, 1.8, velocity(0.18 * texture), -0.22));
        const pattern = index % 2 ? [0, 2, 1, 3, 2, 1] : [0, 1, 2, 3, 1, 2];
        const positions = standby ? [0, 2] : energy > 0.48 ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] : [0, 0.75, 1.5, 2.5, 3.25];
        positions.forEach((at, i) =>
          add("harmony", "piano", range(chord[pattern[i % pattern.length] % chord.length], 53, 72), at, 1.1, velocity(0.11 * texture), -0.06)
        );
        const melodyBeats = standby ? [] : energy > 0.55 ? [0, 1, 1.75, 2.5, 3.25] : index % 4 === 3 ? [0, 2] : [0.5, 1.75, 3];
        melodyBeats.forEach((at, i) =>
          add("melody", "piano", melodyNote(i, i === 0), at, i === melodyBeats.length - 1 ? 1.4 : 1.1, velocity(0.19 * texture), 0.17)
        );
        if (!standby && energy > 0.75 && index % 4 === 0) add("drums", "cymbal", 0, 0, 2.2, 0.05, 0.2);
      } else if (style === "orchestral") {
        // Legato strings, long cello lines and a restrained woodwind melody.
        const swell = (0.82 + 0.18 * Math.sin(((index % 4) * Math.PI) / 4)) * texture;
        chord.forEach((note, i) =>
          add("harmony", "strings", range(note, 60, 78), i * 0.035, 3.95 - i * 0.035, velocity(0.13 * swell), i % 2 ? 0.24 : -0.25)
        );
        add("bass", "cello", range(bass, 36, 52), 0, standby || energy < 0.5 ? 3.95 : 1.95, velocity(0.2 * swell), -0.25);
        if (!standby && energy >= 0.5) add("bass", "cello", range(bass + (index % 2 ? 7 : 0), 36, 55), 2, 1.95, velocity(0.18 * swell), -0.25);
        const fluteBeats = standby ? [] : index % 4 === 2 ? [0.3, 2.1] : energy > 0.6 ? [0, 1, 2.3, 3.25] : [0.3, 1.8, 3];
        fluteBeats.forEach((at, i) =>
          add("melody", "flute", melodyNote(i, i === 0), at, i === fluteBeats.length - 1 ? 1.3 : 1.45, velocity(0.15 * swell), 0.2)
        );
        if (!standby && energy > 0.5 && index % 4 === 0) add("drums", "cymbal", 0, 0, 2.7, 0.075 * energy, 0.15);
      } else if (style === "acoustic" || style === "jazz") {
        const jazz = style === "jazz";
        const swing = jazz ? 2 / 3 : 0.5;
        const bassPositions = jazz && !standby && energy > 0.28 ? [0, 1, 2, 3] : [0, 2];
        bassPositions.forEach((at, i) => {
          const note = i === 3 ? range(degreeNote(progression[(index + 1) % 4], 36) - 1, 34, 52) : bass + [0, 7, 12, 7][i];
          add("bass", "upright", note, at, bassPositions.length === 4 ? 0.9 : 1.75, velocity(0.1 * texture));
        });
        if (jazz) {
          const comps = standby ? [0] : energy > 0.5 ? [swing, 1.5, 2 + swing, 3.5] : [0, 1 + swing, 3];
          comps.forEach((at) => chord.forEach((note, i) => add("harmony", "piano", note, at, 0.7, velocity(0.026 * texture), i % 2 ? 0.28 : -0.28)));
        } else {
          const count = standby ? 4 : 8;
          for (let i = 0; i < count; i++) {
            const note = chord[(i + index) % chord.length];
            add("harmony", "piano", note, (i * 4) / count, 0.82, velocity(0.062 * texture), i % 2 ? 0.3 : -0.3);
          }
        }
        if (!standby && energy > 0.12) {
          [0, 1, 2, 3].forEach((at) => {
            if (at % 2) add("drums", "brush", 0, at, 0.26, 0.036 * energy, -0.18);
            add("drums", "hat", 0, at + swing, 0.24, 0.026 * energy, 0.28);
          });
        }
        const notes = standby ? [0.5] : energy > 0.5 ? [0, swing, 1 + swing, 2.25, 3 + swing] : [0, 1 + swing, 2.5];
        notes.forEach((at, i) => {
          if (standby && index % 2) return;
          add("melody", jazz ? "reed" : "pluck", melodyNote(i, i === 0), at, 0.55 + random() * 0.18, velocity(0.067 * texture), 0.22);
        });
      } else {
        const positions = standby ? [0, 2] : energy > 0.4 ? [0, 0.5, 1.5, 2, 2.5, 3.5] : [0, 1, 2, 3];
        positions.forEach((at, i) =>
          add("bass", "synth", bass + (i % 3 === 2 ? 12 : 0), at, positions.length > 4 ? 0.42 : 0.84, velocity(0.083 * texture))
        );
        const stabs = standby ? [0] : random() < variation ? [0.5, 1.5, 2.5, 3.5] : [0, 2];
        stabs.forEach((at) => chord.forEach((note, i) => add("harmony", "synth", note, at, 0.48, velocity(0.024 * texture), i % 2 ? 0.36 : -0.36)));
        if (!standby) {
          [0, 1, 2, 3].forEach((at) => {
            add("drums", "kick", 0, at, 0.52, 0.09 * (0.5 + energy * 0.5));
            if (at % 2) add("drums", "brush", 0, at, 0.25, 0.06 * energy);
            add("drums", "hat", 0, at + 0.5, 0.23, 0.037 * energy, 0.25);
          });
        }
        const beats = standby ? [0] : [0, 0.75, 1.5, 2.5, 3.25];
        beats.forEach((at, i) => add("melody", "lead", melodyNote(i, i === 0), at, 0.45, velocity(0.052 * texture), 0.23));
      }
      return {
        index,
        events,
        chord: chordName(degree),
        phrase: final ? "Resolution" : standby ? "Standby" : phrase,
        final,
        noiseSeed: Math.floor(random() * 4294967295),
      };
    }
    return { next };
  }

  const table = Float32Array.from({ length: 4096 }, (_, i) => Math.sin((i * Math.PI * 2) / 4096));
  const sine = (cycles) => table[Math.floor(cycles * 4096) & 4095];
  const instruments = {
    pad: { harmonics: [1, 0.18, 0.07], attack: 0.28, release: 0.38, decay: 0.05, chorus: 0.2, vibrato: 0.025 },
    strings: { harmonics: [1, 0.4, 0.24, 0.16, 0.08], attack: 0.14, release: 0.2, decay: 0.06, chorus: 0.17, vibrato: 0.035 },
    cello: { harmonics: [1, 0.45, 0.16, 0.08], attack: 0.07, release: 0.15, decay: 0.18, chorus: 0, vibrato: 0.018 },
    horn: { harmonics: [1, 0.3, 0.2, 0.06], attack: 0.12, release: 0.17, decay: 0.16, chorus: 0, vibrato: 0.026 },
    bass: { harmonics: [1, 0.13, 0.04], attack: 0.045, release: 0.13, decay: 0.3, chorus: 0, vibrato: 0 },
    upright: { harmonics: [1, 0.42, 0.12], attack: 0.009, release: 0.075, decay: 3, chorus: 0, vibrato: 0 },
    piano: { harmonics: [1, 0.34, 0.15, 0.07], attack: 0.008, release: 0.12, decay: 2.3, chorus: 0.11, vibrato: 0 },
    bell: { harmonics: [1, 0.095, 0.28, 0.12], attack: 0.013, release: 0.19, decay: 2.8, chorus: 0.07, vibrato: 0 },
    pluck: { harmonics: [1, 0.47, 0.25, 0.12, 0.06], attack: 0.008, release: 0.09, decay: 3.6, chorus: 0, vibrato: 0 },
    reed: { harmonics: [1, 0.21, 0.35, 0.11, 0.13], attack: 0.08, release: 0.12, decay: 0.5, chorus: 0, vibrato: 0.035 },
    synth: { harmonics: [1, 0.36, 0.23, 0.12], attack: 0.015, release: 0.11, decay: 1.7, chorus: 0.08, vibrato: 0 },
    lead: { harmonics: [1, 0.27, 0.17, 0.09], attack: 0.009, release: 0.095, decay: 1.3, chorus: 0.09, vibrato: 0.014 },
  };

  const sampleVoices = new Set(["piano", "strings", "cello", "flute", "cymbal", "upright"]);

  function renderSample(event, variants, sampleRate, start, duration, left, right, random) {
    const percussion = event.voice === "cymbal";
    const sample = percussion
      ? variants[Math.floor(random() * variants.length)]
      : variants.reduce((best, item) => (Math.abs(item.note - event.note) < Math.abs(best.note - event.note) ? item : best));
    const ratio = (sample.rate / sampleRate) * (percussion ? 1 : Math.pow(2, (event.note - sample.note) / 12));
    const sustained = ["strings", "cello", "flute"].includes(event.voice);
    const release = Math.round(sampleRate * (sustained ? 0.34 : percussion ? 0.24 : 0.55));
    const attack = Math.max(1, Math.round(sampleRate * (sustained ? 0.065 : 0.004)));
    const total = Math.min(left.length - start, duration + release, Math.floor((sample.left.length - 2) / ratio));
    const lGain = Math.sqrt((1 - event.pan) / 2) * event.amplitude;
    const rGain = Math.sqrt((1 + event.pan) / 2) * event.amplitude;
    for (let n = 0; n < total; n++) {
      const pos = n * ratio;
      const i = Math.floor(pos);
      const fraction = pos - i;
      const releaseGain = n < duration ? 1 : Math.pow(Math.max(0, 1 - (n - duration) / release), 2);
      const edge = Math.min(1, n / attack, (total - n - 1) / Math.max(1, sampleRate * 0.04));
      const env = edge * releaseGain;
      const l = sample.left[i] + (sample.left[i + 1] - sample.left[i]) * fraction;
      const sourceR = sample.right || sample.left;
      const r = sourceR[i] + (sourceR[i + 1] - sourceR[i]) * fraction;
      left[start + n] += l * lGain * env;
      right[start + n] += r * rGain * env;
    }
  }

  function createRoom(sampleRate) {
    const length = Math.round(sampleRate * 0.083);
    return {
      left: new Float32Array(length),
      right: new Float32Array(length),
      cursor: 0,
      tailL: new Float32Array(Math.ceil(sampleRate * 0.6)),
      tailR: new Float32Array(Math.ceil(sampleRate * 0.6)),
    };
  }

  function renderBar(measure, sampleRate, tempo, room, samples = {}) {
    const secondsPerBeat = 60 / tempo;
    const frames = Math.round(sampleRate * secondsPerBeat * 4);
    const left = new Float32Array(frames + room.tailL.length);
    const right = new Float32Array(frames + room.tailR.length);
    left.set(room.tailL);
    right.set(room.tailR);
    const random = randomGenerator(measure.noiseSeed);
    measure.events.forEach((event) => {
      const start = Math.round(event.at * secondsPerBeat * sampleRate);
      const duration = Math.min(frames - start, Math.round(event.duration * secondsPerBeat * sampleRate));
      if (duration <= 0) return;
      if (sampleVoices.has(event.voice)) {
        const variants = samples[event.voice];
        if (!variants?.length) throw new Error(`Missing recorded instrument: ${event.voice}`);
        renderSample(event, variants, sampleRate, start, duration, left, right, random);
        return;
      }
      const frequency = 440 * Math.pow(2, (event.note - 69) / 12);
      const lGain = Math.sqrt((1 - event.pan) / 2) * event.amplitude;
      const rGain = Math.sqrt((1 + event.pan) / 2) * event.amplitude;
      const voice = instruments[event.voice];
      let previousNoise = 0;
      let decay = 1;
      const decayRate = Math.exp(-(voice ? voice.decay : event.voice === "hat" ? 30 : 8) / sampleRate);
      const attack = Math.max(1, (voice ? voice.attack : 0.004) * sampleRate);
      const release = Math.max(1, Math.min(duration * 0.45, (voice ? voice.release : 0.035) * sampleRate));
      const increment = frequency / sampleRate;
      let phase = 0;
      for (let n = 0; n < duration; n++) {
        const edge = Math.min(1, n / attack, (duration - n - 1) / release);
        let value = 0;
        if (voice) {
          const p = phase + voice.vibrato * sine((n * 5.1) / sampleRate);
          for (let harmonic = 0; harmonic < voice.harmonics.length; harmonic++) {
            const pitch = event.voice === "bell" && harmonic === 2 ? 2.76 : harmonic + 1;
            value += sine(p * pitch) * voice.harmonics[harmonic];
          }
          if (voice.chorus) value += voice.chorus * (sine(phase * 1.0021) + sine(phase * 0.9979));
          phase += increment;
        } else if (event.voice === "kick" || event.voice === "timpani") {
          const t = n / sampleRate;
          const f = event.voice === "kick" ? 48 : frequency;
          const p = f * t + 2.6 * (1 - Math.exp(-t * 45));
          value = sine(p) + (event.voice === "timpani" ? 0.24 * sine(p * 1.59) : 0);
        } else {
          const white = random() * 2 - 1;
          value = (white - previousNoise) * (event.voice === "brush" ? 0.58 : 0.42);
          previousNoise = white;
        }
        const sample = value * edge * decay;
        left[start + n] += sample * lGain;
        right[start + n] += sample * rGain;
        decay *= decayRate;
      }
    });

    room.tailL.set(left.subarray(frames));
    room.tailR.set(right.subarray(frames));
    for (let i = 0; i < frames; i++) {
      const cursor = room.cursor;
      const delayedL = room.left[cursor];
      const delayedR = room.right[cursor];
      const dryL = left[i];
      const dryR = right[i];
      room.left[cursor] = dryL + delayedR * 0.19;
      room.right[cursor] = dryR + delayedL * 0.19;
      room.cursor = (cursor + 1) % room.left.length;
      const fade = measure.final ? Math.min(1, (frames - 1 - i) / (sampleRate * 0.48)) : 1;
      left[i] = clamp((dryL + delayedL * 0.14) * fade, -0.92, 0.92);
      right[i] = clamp((dryR + delayedR * 0.14) * fade, -0.92, 0.92);
    }
    return { left: left.subarray(0, frames), right: right.subarray(0, frames) };
  }

  globalThis.GenerativeMusic = { styles, keyName, randomGenerator, createComposer, createRoom, renderBar };
})();
