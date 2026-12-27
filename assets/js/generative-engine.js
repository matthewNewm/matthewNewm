/* Seeded composition and recorded-sample rendering, shared by live playback and WAV export. */
(() => {
  const channels = ["drums", "bass", "harmony", "melody"];
  const styles = {
    cinematic: { name: "Cinematic", bpm: 88, voices: ["Timpani", "Cellos", "Violin section", "French horn"] },
    worship: { name: "Worship Instrumental", bpm: 72, voices: ["Soft cymbal", "Low piano", "Piano & pad", "Electric guitar"] },
    ambient: { name: "Piano", bpm: 76, voices: ["Soft cymbal", "Low piano", "Piano accompaniment", "Piano melody"] },
    orchestral: { name: "Orchestral", bpm: 82, voices: ["Soft cymbal", "Cellos", "Violin section", "Flute"] },
    acoustic: { name: "Acoustic", bpm: 106, voices: ["Soft cymbal", "Upright bass", "Piano", "Flute"] },
    jazz: { name: "Jazz", bpm: 112, voices: ["Ride cymbal", "Walking bass", "Jazz piano", "Piano melody"] },
    electronic: { name: "Electronic", bpm: 122, voices: ["Electronic drums", "Synth bass", "Synth chords", "Synth lead"] },
  };
  const leads = {
    cinematic: { horn: "French horn", harp: "Harp", flute: "Flute", piano: "Grand piano" },
    worship: { guitar: "Electric guitar (modeled)", piano: "Grand piano", harp: "Harp", flute: "Flute" },
    ambient: { piano: "Grand piano", flute: "Flute", harp: "Harp" },
    orchestral: { flute: "Flute", piano: "Grand piano", horn: "French horn", harp: "Harp" },
    acoustic: { flute: "Flute", piano: "Grand piano", pluck: "Synth pluck" },
    jazz: { piano: "Grand piano", flute: "Flute", reed: "Synth reed" },
    electronic: { lead: "Synth lead", piano: "Grand piano", flute: "Flute" },
  };
  const defaultLead = (style) => Object.keys(leads[style])[0];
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
    const symphonic = style === "cinematic" || style === "orchestral";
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
    const lead = config.lead || defaultLead(style);
    const contours = [
      [0, 1, 2, 1, -1],
      [0, -1, -2, 0, 1],
      [0, 2, 1, -1, -2],
      [0, -2, -1, 1, 0],
    ];
    let motif = pick(contours);
    let response;
    let rhythm = 0;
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
      // Try every close inversion, balancing hand position against individual voice movement.
      const floor = symphonic ? 55 : 49;
      const center = symphonic ? 65 : 59;
      const candidates = [];
      for (const rootNote of raw) {
        const low = range(rootNote, floor, floor + 11);
        const notes = raw.map((note) => low + mod(note - low, 12)).sort((a, b) => a - b);
        candidates.push(notes);
      }
      const cost = (notes) =>
        notes.reduce(
          (sum, n, i) =>
            sum + Math.abs(n - (oldVoicing[i] ?? center)) + 0.35 * Math.abs(n - center) + (i && n - notes[i - 1] === 1 && n < 59 ? 8 : 0),
          0
        );
      oldVoicing = candidates.sort((a, b) => cost(a) - cost(b))[0];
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
      const position = index % 4;
      if (!position && !final) {
        const pool = style === "jazz" && !isMinor ? progressions.jazz : isMinor ? progressions.minor : progressions.major;
        if (index % 8 === 0) {
          // Choose the second half early, so the bass can approach the actual next root.
          const options = pool.filter((p) => p !== progression && (index || p[0] === 0));
          progression = pick(options);
          response = pick(pool.filter((p) => p !== progression && (p[3] === 0 || p[3] === 4)));
          if (index && random() < 0.2 + variation * 0.8) motif = pick(contours.filter((m) => m !== motif));
          if (!index || random() < variation) rhythm = pick([0, 1, 2]);
          phrase = index === 0 ? "Opening" : index % 24 === 16 ? "Breakdown" : "Theme";
        } else {
          progression = response;
          phrase = energy > 0.6 ? "Full arrangement" : "Answer";
        }
      }
      const degree = final ? 0 : progression[position];
      const chord = voiceChord(degree);
      const bass = range(degreeNote(degree, 36), 36, 47);
      const fifth = bass + chordNotes(degree)[2] - chordNotes(degree)[0];
      const texture = final ? 0.5 : standby ? 0.25 : phrase === "Breakdown" ? 0.45 : phrase === "Full arrangement" ? 1 : 0.68 + energy * 0.25;
      const events = [];
      const enabled = settings.layers;
      const add = (layer, voice, note, at, duration, amplitude, pan = 0) => {
        if (!enabled[layer] || at >= 4 || duration <= 0) return;
        const human = style === "electronic" ? 0.003 : 0.012;
        // The ensemble leans into the middle of the bar and relaxes before the cadence.
        const motion = style === "electronic" ? 0 : (position === 3 ? 0.032 : -0.013) * Math.sin((at * Math.PI) / 4);
        const offset = clamp(at + motion + ((random() - 0.5) * human * config.tempo) / 60, 0, 3.99);
        if (voice === "horn") note -= 12;
        if (layer === "melody" && !settings.mix) amplitude *= Math.pow(10, (settings.trim ?? 0) / 20);
        const overlap = voice === "strings" || voice === "cello" ? 0.14 : voice === "piano" ? 0.055 : 0;
        const hold = duration >= 3.7 ? 4 - offset + overlap : Math.min(duration, 4 - offset + overlap);
        events.push({ layer, voice, note, at: offset, duration: hold, amplitude, pan });
      };
      const arc = [0.92, 1, 1.09, 0.87][position];
      const velocity = (base) => base * arc * (0.93 + random() * 0.14);
      const playLine = (beats, level) => {
        if (!beats.length) return;
        const answer = index % 8 >= 4;
        const contour = answer && variation > 0.3 ? motif.map((n) => -n) : motif;
        const pitches = [];
        for (let d = -7; d < 16; d++) {
          let note = degreeNote(d, 60);
          if (isMinor && degree === 4 && mod(d, 7) === 6) note++;
          if (note >= 63 && note <= 81) pitches.push({ note, chordTone: [0, 2, 4].includes(mod(d - degree, 7)) });
        }
        const target = previousMelody === null ? 70 + Math.floor(random() * 5) : previousMelody;
        const anchor = pitches
          .filter((p) => p.chordTone)
          .sort((a, b) => {
            const cost = (n) => Math.abs(n - target) + 0.3 * Math.abs(n - 72) + (n === previousMelody ? 3 : 0);
            return cost(a.note) - cost(b.note);
          })[0];
        const origin = pitches.indexOf(anchor);
        const direction = origin < 2 ? 1 : origin > pitches.length - 3 ? -1 : Math.sign(contour[1]) * (position % 2 ? -1 : 1);
        beats.forEach((beat, i) => {
          let step = contour[i] * Math.sign(contour[1]) * direction;
          if (i > 0 && random() < 0.2 * variation) step += pick([-1, 1]);
          const desired = clamp(origin + step, 0, pitches.length - 1);
          const last = i === beats.length - 1;
          const strong = !i || last || beat === 2;
          const cost = (p, j) =>
            Math.abs(j - desired) +
            (p.note === previousMelody ? 1.6 : 0) +
            Math.max(0, Math.abs(p.note - (previousMelody ?? target)) - 5) +
            (strong && !p.chordTone ? 4 : 0);
          const best = pitches.reduce((b, p, j) => (cost(p, j) < cost(pitches[b], b) ? j : b), 0);
          const note = pitches[best].note;
          const gap = (beats[i + 1] ?? 4) - beat;
          const breath = last && position === 3 ? 0.57 : 0.97;
          const duration = lead === "piano" ? Math.min(2.8, gap * breath + 0.39) : gap * breath;
          const accent = !i ? 1 : last ? 0.83 : beat % 1 ? 0.76 : 0.91;
          add("melody", lead, note, beat + 0.02, duration, velocity(level * accent), 0.15);
          previousMelody = note;
        });
      };
      const leadLevel = { horn: 0.121, harp: 0.225, guitar: 0.084, piano: 0.214, flute: 0.098, lead: 0.058, reed: 0.057, pluck: 0.071 }[lead];
      const line = (beats) => {
        if (style !== "cinematic" && style !== "worship" && style !== "electronic" && rhythm && beats.length >= 3 && !standby) {
          const offbeat = style === "jazz" ? 0.655 : 0.5;
          const alternatives =
            rhythm === 1
              ? [
                  [offbeat, 1, 2, 3],
                  [0, 1 + offbeat, 2],
                  [0, 1, 1 + offbeat, 3],
                ]
              : [
                  [0, 1, 2 + offbeat],
                  [offbeat, 2, 3],
                  [0, offbeat, 2, 2 + offbeat],
                ];
          if (position !== 3 && energy < 0.68) beats = alternatives[position];
        }
        playLine(beats, leadLevel * texture);
      };
      const drumsOnly = settings.mix
        ? channelGain(settings.mix, "drums") > 0 && channels.slice(1).every((id) => !channelGain(settings.mix, id))
        : enabled.drums && !enabled.bass && !enabled.harmony && !enabled.melody;
      const cymbal = (at, level, duration) => add("drums", "cymbal", 0, at, duration, velocity(level), 0.26);

      if (final) {
        const harmonyVoice = symphonic ? "strings" : style === "electronic" ? "synth" : "piano";
        const bassVoice = symphonic ? "cello" : style === "ambient" || style === "worship" ? "piano" : style === "electronic" ? "synth" : "upright";
        chord.forEach((note, i) =>
          add("harmony", harmonyVoice, note, 0.035 + i * 0.036, 3.1, style === "electronic" ? 0.036 : 0.109, -0.22 + 0.11 * i)
        );
        add("bass", bassVoice, bass, 0, 3.25, style === "electronic" ? 0.085 : 0.18, -0.09);
        add("melody", lead, range(degreeNote(0, 72), 65, 76), 0.22, 2.6, leadLevel * 0.72, 0.15);
        if (style === "cinematic") add("drums", "timpani", range(bass, 41, 52), 0, 3, 0.19, -0.07);
        else if (drumsOnly && style !== "electronic") cymbal(0, 0.075, 3);
        if (style === "worship") chord.forEach((n) => add("harmony", "pad", n, 0, 3.55, 0.025));
      } else if (style === "cinematic") {
        // Broaden the high strings over a low pulse, then leave space for the brass to answer.
        const build = [0.72, 0.83, 1, 0.8, 0.79, 0.95, 1.1, 0.74][index % 8] * texture;
        const moving = energy > 0.44 && !standby && position !== 3;
        chord.forEach((n, i) =>
          add("harmony", "strings", n + (i === 2 ? 12 : 0), i * 0.025, 4, velocity((i === 2 ? 0.094 : 0.16) * build), -0.48 + i * 0.26)
        );
        const pattern = moving ? [bass, fifth, bass + 12, fifth] : [bass, position === 3 ? bass : fifth];
        pattern.forEach((note, i) =>
          add("bass", "cello", note, (i * 4) / pattern.length, 4 / pattern.length, velocity((i ? 0.172 : 0.223) * build), 0.28)
        );
        const hits = moving ? [0, 1.5, 3] : [0];
        hits.forEach((at, i) =>
          add("drums", "timpani", range(i === 1 ? fifth : bass, 41, 52), at, i ? 0.91 : 1.85, velocity((i ? 0.13 : 0.22) * build), -0.08)
        );
        if (!standby) playLine(position === 3 ? [0] : moving ? [0, 1.5, 2, 3] : position % 2 ? [0.5, 2] : [0, 2.5], leadLevel * build);
      } else if (style === "worship") {
        // Open piano voicings and a slow pad under a delayed, picked line.
        add("bass", "piano", bass, 0, 3.9, velocity(0.2 * texture), -0.08);
        if (!standby && energy > 0.5) add("bass", "piano", bass + 12, 2, 1.8, velocity(0.115 * texture), -0.1);
        chord.forEach((note, i) => add("harmony", "pad", note + (i === 1 ? 12 : 0), 0, 4, velocity(0.033 * texture), (i - 1) * 0.5));
        const keys = standby ? [0, 1] : energy > 0.6 ? [0, 0.5, 1.5, 2, 2.5, 3.5] : [0, 0.55, 1.5, 2.5];
        keys.forEach((at, i) =>
          add("harmony", "piano", chord[[0, 2, 1, 2, 0, 1][i]], at, 3.92 - at, velocity((i === 0 ? 0.135 : 0.1) * texture), -0.21)
        );
        if (!standby) line(position === 3 ? [0, 1.5] : energy > 0.58 ? [0, 0.75, 1.5, 2.5, 3.25] : position % 2 ? [0, 2.5] : [0.5, 1.5, 2]);
        if (drumsOnly || (!standby && position === 0)) cymbal(0, 0.035 + energy * 0.022, 3.8);
        if (!standby && energy > 0.65) cymbal(2, 0.024, 1.25);
      } else if (style === "ambient") {
        // Half pedal through each harmony. Lower notes ring under a lighter right hand.
        const quiet = standby || phrase === "Breakdown";
        add("bass", "piano", bass, 0, 3.75, velocity(0.175 * texture), -0.19);
        if (!quiet && position !== 3) add("bass", "piano", fifth, 1.48, 2.32, velocity(0.102 * texture), -0.14);
        const pattern = index % 2 ? [0, 2, 1, 3, 2, 1, 0, 1] : [0, 1, 3, 2, 1, 2, 3, 1];
        const positions = quiet
          ? [0.08, 1]
          : energy > 0.62
            ? [0.05, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]
            : position === 3
              ? [0.07, 0.56, 1.06]
              : [0.05, 0.52, 1, 2.04, 2.54];
        positions.forEach((at, i) => add("harmony", "piano", chord[pattern[i]], at, 3.88 - at, velocity((i % 2 ? 0.087 : 0.116) * texture), -0.055));
        if (!standby)
          line(
            position === 3
              ? [0.08, 1.04]
              : quiet
                ? [0.5, 2]
                : energy > 0.55
                  ? [0, 0.5, 1.5, 2, 3]
                  : [
                      [0.48, 1.5, 2],
                      [0, 1, 2.48],
                      [0.48, 1.5, 2, 3],
                    ][position]
          );
        if (drumsOnly || (!standby && !position)) cymbal(0, energy > 0.75 || drumsOnly ? 0.038 : 0.012, 3);
      } else if (style === "orchestral") {
        const swell = texture * arc;
        chord.forEach((note, i) => add("harmony", "strings", note, i * 0.018, 4, velocity(0.122 * swell), -0.4 + i * 0.23));
        const moving = !standby && energy >= 0.5 && position !== 3;
        add("bass", "cello", bass, 0, moving ? 2 : 4, velocity(0.194 * swell), 0.23);
        if (moving) add("bass", "cello", fifth, 2, 2, velocity(0.155 * swell), 0.23);
        if (!standby) line(position === 3 ? [0, 1.5] : energy > 0.6 ? [0, 1, 2, 2.5] : position % 2 ? [0, 2] : [0.5, 1.5, 2]);
        if (drumsOnly || (!standby && !position)) cymbal(0, 0.06 * (0.35 + energy), 3);
      } else if (style === "acoustic" || style === "jazz") {
        const jazz = style === "jazz";
        const swing = jazz ? 0.655 : 0.5;
        const walking = jazz && !standby && energy > 0.28;
        const third = bass + chordNotes(degree)[1] - chordNotes(degree)[0];
        const nextRoot = position < 3 ? progression[position + 1] : index % 8 === 3 ? response[0] : null;
        const approach = nextRoot === null ? third : range(degreeNote(nextRoot, 36), 36, 47) - 1;
        const lineBass = walking ? [bass, third, fifth, approach] : [bass, fifth];
        lineBass.forEach((note, i) =>
          add("bass", "upright", note, walking ? i : i * 2, walking ? 0.91 : 1.68, velocity((i ? 0.169 : 0.201) * texture))
        );
        if (jazz) {
          const comps = standby ? [0] : position === 3 ? [0, 2 + swing] : index % 2 ? [swing, 2, 3 + swing] : [0, 1 + swing, 3];
          comps.forEach((at, j) =>
            chord.forEach((note, i) => add("harmony", "piano", note, at + 0.013 * i, j ? 0.48 : 1.18, velocity(0.072 * texture), -0.12))
          );
        } else {
          const pattern = index % 2 ? [0, 1, 2, 1, 0, 2, 1, 2] : [0, 2, 1, 2, 0, 1, 2, 1];
          pattern.forEach((step, i) => {
            if (!standby || i % 2 === 0) add("harmony", "piano", chord[step], i * 0.5, 1.18, velocity((i % 2 ? 0.075 : 0.107) * texture), -0.14);
          });
        }
        if (drumsOnly || (!standby && energy > 0.12)) {
          const level = 0.013 + energy * 0.039;
          (jazz ? [0, 1, 1 + swing, 2, 3, 3 + swing] : [1, 3]).forEach((at) =>
            cymbal(at, level * (at % 1 ? 0.45 : at % 2 ? 1 : 0.7), jazz ? 0.72 : 0.48)
          );
        }
        if (!standby)
          line(
            position === 3
              ? [0, 1 + swing]
              : energy > 0.5
                ? [0, swing, 1 + swing, 2, 3 + swing]
                : index % 2
                  ? [swing, 1 + swing, 2, 3]
                  : [0, 1 + swing, 2]
          );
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
        line(beats);
      }
      // A pianist cannot strike the same key twice at once. Let the melody own unisons.
      const performance = events.filter(
        (event) =>
          event.voice !== "piano" ||
          event.layer === "melody" ||
          !events.some(
            (other) => other.layer === "melody" && other.voice === "piano" && other.note === event.note && Math.abs(other.at - event.at) < 0.12
          )
      );
      return {
        index,
        events: performance,
        mix: settings.mix,
        space: settings.space ?? 0.32,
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
    pad: { harmonics: [1, 0.24, 0.11, 0.04], attack: 0.52, release: 0.54, decay: 0.045, chorus: 0.31, vibrato: 0.009 },
    pluck: { harmonics: [1, 0.47, 0.25, 0.12, 0.06], attack: 0.008, release: 0.09, decay: 3.6, chorus: 0, vibrato: 0 },
    reed: { harmonics: [1, 0.21, 0.35, 0.11, 0.13], attack: 0.08, release: 0.12, decay: 0.5, chorus: 0, vibrato: 0.035 },
    synth: { harmonics: [1, 0.36, 0.23, 0.12], attack: 0.015, release: 0.11, decay: 1.7, chorus: 0.08, vibrato: 0 },
    lead: { harmonics: [1, 0.27, 0.17, 0.09], attack: 0.009, release: 0.095, decay: 1.3, chorus: 0.09, vibrato: 0.014 },
  };

  const sampleVoices = new Set(["horn", "harp", "timpani", "piano", "strings", "cello", "flute", "cymbal", "upright"]);

  function renderSample(event, variants, sampleRate, start, duration, left, right, random) {
    const percussion = event.voice === "cymbal";
    const sample = percussion
      ? variants[Math.floor(random() * variants.length)]
      : variants.reduce((best, item) => (Math.abs(item.note - event.note) < Math.abs(best.note - event.note) ? item : best));
    const bow = event.voice === "strings" || event.voice === "cello";
    const flute = event.voice === "flute" || event.voice === "horn";
    const piano = event.voice === "piano";
    // The recorded pizzicato A speaks about 34 cents sharp against the grand.
    const tuning = event.voice === "upright" && sample.note === 45 ? -0.34 : 0;
    const drift = (random() - 0.5) * (percussion ? 1.8 : piano ? 0.012 : 0.055);
    const ratio = (sample.rate / sampleRate) * Math.pow(2, ((percussion ? 0 : event.note - sample.note) + tuning + drift) / 12);
    const releaseSeconds =
      event.voice === "harp"
        ? 0.82
        : event.voice === "timpani"
          ? 0.45
          : piano
            ? event.duration > 2
              ? 1.13
              : 0.61
            : bow
              ? 0.54
              : flute
                ? 0.105
                : percussion
                  ? 0.31
                  : 0.14;
    const release = Math.round(sampleRate * releaseSeconds);
    const attack = Math.max(1, sampleRate * (bow ? 0.16 : flute ? 0.028 : 0.002));
    // Enter a slow bow at varying points in its swell. Keep piano and pluck transients intact.
    const offset = sample.rate * (bow ? 0.22 + random() * 0.46 : flute ? 0.009 * random() : 0);
    const total = Math.min(left.length - start, duration + release, Math.floor((sample.left.length - 2 - offset) / ratio));
    const sourceR = sample.right || sample.left;
    const brightness = clamp(event.amplitude / 0.22, 0, 1);
    const cutoff = piano ? 1380 + 6200 * brightness ** 2 : percussion ? 7100 : 9800;
    const blend = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
    let filteredL = 0;
    let filteredR = 0;
    const lGain = Math.sqrt((1 - event.pan) / 2) * event.amplitude;
    const rGain = Math.sqrt((1 + event.pan) / 2) * event.amplitude;
    for (let n = 0; n < total; n++) {
      const pos = offset + n * ratio;
      const i = Math.floor(pos);
      const fraction = pos - i;
      const releaseGain = n < duration ? 1 : Math.pow(Math.max(0, 1 - (n - duration) / release), 2);
      const edge = Math.min(1, n / attack, (total - n - 1) / Math.max(1, sampleRate * 0.04));
      const progress = Math.min(1, n / duration);
      const swell = bow || flute ? 0.78 + 0.88 * progress * (1 - progress) : 1;
      const env = edge * releaseGain * swell;
      const l = sample.left[i] + (sample.left[i + 1] - sample.left[i]) * fraction;
      const r = sourceR[i] + (sourceR[i + 1] - sourceR[i]) * fraction;
      filteredL += blend * (l - filteredL);
      filteredR += blend * (r - filteredR);
      left[start + n] += filteredL * lGain * env;
      right[start + n] += filteredR * rGain * env;
    }
  }

  // Damped string modes with a changing pick position, soft amplifier saturation and dotted-eighth repeats.
  function guitar(event, rate, start, length, beat, left, right, random) {
    const frequency = 440 * Math.pow(2, (event.note - 69) / 12);
    const pick = 0.17 + random() * 0.07;
    const step = frequency / rate;
    const delay = Math.round(0.75 * beat * rate);
    const total = Math.min(left.length - start, length + Math.round(rate * 0.55));
    const partials = Array.from({ length: 9 }, (_, index) => {
      const h = index + 1;
      return { step: step * h * Math.sqrt(1 + h * h * 0.000022), gain: sine((h * pick) / 2) / h, decay: Math.exp(-(1.3 + 0.26 * h * h) / rate) };
    });
    for (let i = 0; i < total; i++) {
      let sample = 0;
      for (const mode of partials) {
        sample += mode.gain * sine(mode.step * i);
        mode.gain *= mode.decay;
      }
      const env = Math.min(1, i / (0.035 * rate), (total - 1 - i) / (0.38 * rate));
      const value = event.amplitude * Math.tanh(sample * 1.7) * env;
      const n = start + i;
      left[n] += value * 0.61;
      right[n] += value * 0.78;
      if (n + delay < left.length) left[n + delay] += value * 0.29;
      if (n + delay * 2 < left.length) right[n + delay * 2] += value * 0.16;
    }
  }

  function createRoom(sampleRate) {
    // Four unequal delays with orthogonal feedback and high-frequency absorption.
    const line = (seconds) => ({ buffer: new Float32Array(Math.round(sampleRate * seconds)), cursor: 0, low: 0 });
    return {
      lines: [0.0311, 0.0377, 0.0433, 0.0539].map(line),
      damping: 1 - Math.exp((-2 * Math.PI * 5200) / sampleRate),
      tailL: new Float32Array(Math.ceil(sampleRate * 1.2)),
      tailR: new Float32Array(Math.ceil(sampleRate * 1.2)),
    };
  }

  function reflect(line, input, damping) {
    const value = line.buffer[line.cursor];
    line.buffer[line.cursor] = input;
    if (++line.cursor === line.buffer.length) line.cursor = 0;
    line.low += damping * (value - line.low);
    return line.low;
  }

  // Keep transients below the ceiling without chopping their peaks.
  const limit = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.23 * Math.tanh((Math.abs(x) - 0.7) / 0.23)));

  function renderChannel(measure, sampleRate, tempo, room, samples) {
    const secondsPerBeat = 60 / tempo;
    const barFrames = Math.round((sampleRate * 240) / tempo);
    const frames = measure.frames ?? barFrames + (measure.final ? Math.round(sampleRate * 1.7) : 0);
    const left = new Float32Array(frames + room.tailL.length);
    const right = new Float32Array(frames + room.tailR.length);
    left.set(room.tailL);
    right.set(room.tailR);
    const random = randomGenerator(measure.noiseSeed);
    measure.events.forEach((event) => {
      const extra = measure.final ? Math.max(0, frames - barFrames - Math.round(0.62 * sampleRate)) : 0;
      const start = Math.round(event.at * secondsPerBeat * sampleRate + (event.layer === "melody" ? extra * 0.72 : 0));
      const duration = Math.round(event.duration * secondsPerBeat * sampleRate + (event.layer === "melody" ? 0 : extra));
      if (duration <= 0) return;
      if (event.voice === "guitar") return guitar(event, sampleRate, start, duration, secondsPerBeat, left, right, random);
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
      for (let n = 0; n < duration && start + n < left.length; n++) {
        const edge = Math.min(1, n / attack, (duration - n - 1) / release);
        let value = 0;
        if (voice) {
          const p = phase + voice.vibrato * sine((n * 5.1) / sampleRate);
          for (let harmonic = 0; harmonic < voice.harmonics.length; harmonic++) {
            const pitch = harmonic + 1;
            value += sine(p * pitch) * voice.harmonics[harmonic];
          }
          if (voice.chorus) value += voice.chorus * (sine(phase * 1.0021) + sine(phase * 0.9979));
          phase += increment;
        } else if (event.voice === "kick") {
          const t = n / sampleRate;
          const p = 48 * t + 2.6 * (1 - Math.exp(-t * 45));
          value = sine(p);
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
    const [a, b, c, d] = room.lines;
    const absorption = room.damping;
    const space = measure.space ?? 0.32;
    const feedback = 0.305 + 0.138 * space;
    const wetL = new Float32Array(frames);
    const wetR = new Float32Array(frames);
    const wet = 0.46 * space;
    const previous = room.wet ?? wet;
    room.wet = wet;
    for (let i = 0; i < frames; i++) {
      const dryL = left[i];
      const dryR = right[i];
      const sum = a.low + b.low;
      const diff = a.low - b.low;
      const pair = c.low + d.low;
      const side = c.low - d.low;
      const v1 = reflect(a, dryL + feedback * (sum + pair), absorption);
      const v2 = reflect(b, dryR + feedback * (diff + side), absorption);
      const v3 = reflect(c, dryR + feedback * (sum - pair), absorption);
      const v4 = reflect(d, -dryL + feedback * (diff - side), absorption);
      const mix = previous + (wet - previous) * Math.min(1, i / (sampleRate * 0.08));
      const fade = measure.final ? Math.min(1, (frames - 1 - i) / (sampleRate * 0.62)) : 1;
      const scale = 1.52 * fade;
      wetL[i] = mix * (v1 + v3 - v4) * scale;
      wetR[i] = mix * (v2 - v4 + v1) * scale;
      left[i] *= scale;
      right[i] *= scale;
    }
    return { left: left.subarray(0, frames), right: right.subarray(0, frames), wetL, wetR };
  }

  function renderStems(measure, rate, tempo, room, samples) {
    if (!room.buses) room.buses = channels.map(() => createRoom(rate));
    return channels.map((layer, index) => {
      const events = measure.events.filter((event) => event.layer === layer);
      return renderChannel({ ...measure, events, noiseSeed: measure.noiseSeed + index }, rate, tempo, room.buses[index], samples);
    });
  }

  function channelGain(mix, layer) {
    if (!mix) return 1;
    const channel = mix[layer];
    if (channel.mute || (!channel.solo && channels.some((id) => mix[id].solo))) return 0;
    return Math.pow(10, channel.db / 20);
  }

  // Use the same stereo pan law as Web Audio's StereoPannerNode.
  function renderBar(measure, rate, tempo, room, samples = {}, mix = measure.mix) {
    const stems = renderStems(measure, rate, tempo, room, samples);
    const left = new Float32Array(stems[0].left.length);
    const right = new Float32Array(left.length);
    stems.forEach((stem, index) => {
      const id = channels[index];
      const gain = channelGain(mix, id);
      if (!gain) return;
      const { pan, send } = mix?.[id] ?? { pan: 0, send: 1 };
      const cross = Math.sin((Math.abs(pan) * Math.PI) / 2);
      const direct = Math.cos((pan * Math.PI) / 2);
      for (let i = 0; i < left.length; i++) {
        const l = stem.left[i] + stem.wetL[i] * send;
        const r = stem.right[i] + stem.wetR[i] * send;
        left[i] += gain * (pan < 0 ? l + r * cross : l * direct);
        right[i] += gain * (pan < 0 ? r * direct : r + l * cross);
      }
    });
    for (let i = 0; i < left.length; i++) {
      left[i] = limit(left[i]);
      right[i] = limit(right[i]);
    }
    return { left, right };
  }

  // Preserve tempo. Reserve a complete cadence, with the exact remainder in its release.
  function planEnding(seconds, rate, tempo) {
    const frames = Math.round(seconds * rate);
    const bar = Math.round((rate * 240) / tempo);
    const count = Math.max(0, Math.floor((frames - bar * 0.68 - rate * 0.52) / bar));
    return { count, last: frames - count * bar };
  }

  globalThis.GenerativeMusic = {
    styles,
    leads,
    defaultLead,
    keyName,
    randomGenerator,
    createComposer,
    createRoom,
    channels,
    channelGain,
    limit,
    renderBar,
    renderStems,
    planEnding,
  };
})();
