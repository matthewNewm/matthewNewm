(() => {
  const play = document.querySelector("#mix-play");
  const reset = document.querySelector("#mix-reset");
  const status = document.querySelector("#mix-status");
  const transport = document.querySelector("#mix-transport");
  const recall = document.querySelector("#mix-recall");
  const trackSelect = document.querySelector("#mix-track");
  const tracks = {
    pop: { name: "Soundcheck Pop", bpm: 132, meter: 4, genre: "SYNTH POP", channels: ["Drums", "Bass", "Keys", "Lead"] },
    orchestral: { name: "Orchestral", bpm: 100, meter: 4, genre: "ORCHESTRAL", channels: ["Timpani", "Cellos", "Strings", "Horns"] },
    classical: { name: "Classical", bpm: 108, meter: 3, genre: "CLASSICAL", channels: ["Piano", "Cello", "Viola", "Violin"] },
    jazz: { name: "Jazz", bpm: 118, meter: 4, genre: "JAZZ", channels: ["Brushes", "Upright Bass", "Piano", "Sax"] },
  };
  const strips = Array.from(document.querySelectorAll(".backstage-channel")).map((element) => ({
    name: element.querySelector("h3"),
    fader: element.querySelector(".backstage-fader"),
    mute: element.querySelector(".backstage-mute"),
    solo: element.querySelector(".backstage-solo"),
    pan: element.querySelector(".backstage-pan-input"),
    knob: element.querySelector(".backstage-knob"),
    panValue: element.querySelector(".backstage-pan-value"),
    output: element.querySelector(".backstage-db"),
    meters: Array.from(element.querySelectorAll(".backstage-meter span")),
  }));
  const master = strips[strips.length - 1];
  const channels = strips.slice(0, -1);
  let context;
  let buffers;
  let sources = [];
  let running = false;
  let frame = 0;
  let scene;
  let startToken = 0;

  const pressed = (button) => button && button.getAttribute("aria-pressed") === "true";
  const toggle = (button) => button.setAttribute("aria-pressed", String(!pressed(button)));
  const level = (strip) => {
    const db = Number(strip.fader.value);
    const excluded = strip !== master && channels.some((channel) => pressed(channel.solo)) && !pressed(strip.solo);
    return pressed(strip.mute) || excluded || db === -60 ? 0 : Math.pow(10, db / 20);
  };

  function updateAll() {
    strips.forEach((strip) => {
      const db = Number(strip.fader.value);
      strip.output.textContent = db === -60 ? "−∞ dB" : `${db} dB`;
      strip.fader.setAttribute("aria-valuetext", strip.output.textContent);
      if (strip.pan) {
        const pan = Number(strip.pan.value);
        strip.panValue.textContent = pan === 0 ? "C" : `${pan < 0 ? "L" : "R"} ${Math.abs(pan)}`;
        strip.pan.setAttribute("aria-valuetext", strip.panValue.textContent);
        strip.knob.style.setProperty("--pan-angle", `${pan * 1.35}deg`);
        if (context && strip.panner) strip.panner.pan.setTargetAtTime(pan / 100, context.currentTime, 0.02);
      }
      if (context && strip.gain) strip.gain.gain.setTargetAtTime(level(strip), context.currentTime, 0.015);
    });
  }

  // Original eight-bar synth-pop groove at 132 BPM, synthesized locally.
  function createPopLoops(audio) {
    const beat = 60 / 132;
    const step = beat / 4;
    const length = Math.round(beat * 32 * audio.sampleRate);
    const chords = [
      [60, 64, 67, 71],
      [57, 60, 64, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 67],
      [60, 64, 67, 74],
      [57, 60, 64, 69],
      [53, 57, 60, 67],
      [55, 59, 62, 65],
    ];
    const roots = [36, 33, 41, 43, 36, 33, 41, 43];
    const melody = [
      [76, 79, 81, 79, 72, 76, 74, 76],
      [76, 72, 69, 72, 76, 79, 76, 74],
      [77, 76, 72, 69, 72, 76, 77, 79],
      [74, 79, 83, 81, 79, 74, 71, 74],
      [76, 79, 84, 83, 79, 76, 74, 79],
      [81, 79, 76, 72, 76, 79, 81, 76],
      [77, 81, 84, 81, 79, 77, 76, 72],
      [74, 79, 77, 74, 71, 74, 79, 71],
    ];
    const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
    const envelope = (t, duration, attack, decay) => Math.max(0, Math.min(1, t * attack, (duration - t) * 100)) * Math.exp(-t * decay);
    let seed = 451;

    return Array.from({ length: 4 }, (_, channel) => {
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const t = i / audio.sampleRate;
        const bar = Math.min(7, Math.floor(t / (beat * 4)));
        const tick = Math.floor(t / step) % 16;
        const quarter = t % beat;
        const eighth = t % (beat / 2);
        const sixteenth = t % step;
        let sample = 0;
        if (channel === 0) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const noise = (seed / 4294967296) * 2 - 1;
          const kick = Math.sin(2 * Math.PI * (49 * quarter + 2.8 * (1 - Math.exp(-quarter * 44)))) * Math.exp(-22 * quarter);
          const snare = (tick >= 4 && tick < 8) || tick >= 12 ? noise * Math.exp(-25 * quarter) : 0;
          const hat = noise * Math.exp(-(tick % 4 === 2 ? 42 : 100) * sixteenth);
          sample = 0.19 * kick + 0.075 * snare + (tick % 2 === 0 ? 0.026 : 0.012) * hat;
        } else if (channel === 1) {
          const bassPattern = [0, 0, 12, 7, 0, 0, 7, 12, 0, 0, 12, 7, 0, 7, 12, 7];
          const phase = 2 * Math.PI * hz(roots[bar] + bassPattern[tick]) * sixteenth;
          const env = envelope(sixteenth, step, 160, 5);
          sample = 0.155 * env * (Math.sin(phase) + 0.24 * Math.sin(phase * 2) + 0.1 * Math.sin(phase * 3));
        } else if (channel === 2) {
          const chordTime = tick % 4 === 2 || tick % 4 === 3 ? (t % beat) - beat / 2 : t % beat;
          const offbeat = tick % 4 >= 2;
          const duration = offbeat ? beat / 2 : beat / 4;
          const env = envelope(chordTime, duration, 140, 8);
          sample =
            0.039 *
            env *
            chords[bar].reduce((sum, note) => {
              const phase = 2 * Math.PI * hz(note) * chordTime;
              return sum + Math.sin(phase) + 0.24 * Math.sin(phase * 2);
            }, 0);
        } else {
          const note = melody[bar][Math.floor(tick / 2)];
          const phase = 2 * Math.PI * hz(note) * eighth;
          const env = envelope(eighth, beat / 2, 160, 6);
          const accent = tick % 4 < 2 ? 1 : 0.72;
          sample = 0.095 * accent * env * (Math.sin(phase) + 0.3 * Math.sin(phase * 2) + 0.15 * Math.sin(phase * 3));
        }
        samples[i] = sample * Math.min(1, i / 128, (length - 1 - i) / 128);
      }
      return buffer;
    });
  }

  // Original genre-specific chamber, orchestral and jazz arrangements.
  // Instrument stems use independent additive voices and percussion synthesis.
  function createAlternateLoops(audio, style) {
    const track = tracks[style];
    const beat = 60 / track.bpm;
    const length = Math.round(beat * track.meter * 8 * audio.sampleRate);
    const buffers = Array.from({ length: 4 }, () => audio.createBuffer(1, length, audio.sampleRate));
    const data = buffers.map((buffer) => buffer.getChannelData(0));
    const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
    const wave = (phase) => Math.sin(phase);
    let seed = 1771;
    const noise = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    function paint(channel, position, duration, voice) {
      const first = Math.round(position * beat * audio.sampleRate);
      const seconds = duration * beat;
      const count = Math.min(length - first, Math.round(seconds * audio.sampleRate));
      for (let i = 0; i < count; i++) {
        data[channel][first + i] += voice(i / audio.sampleRate, seconds);
      }
    }

    function playNote(channel, position, duration, note, voice, volume) {
      const f = hz(note);
      paint(channel, position, duration, (t, seconds) => {
        const phase = 2 * Math.PI * f * t;
        const bowed = voice === "strings" || voice === "cello" || voice === "violin" || voice === "viola";
        const attack = bowed ? 12 : voice === "horn" || voice === "sax" ? 24 : 220;
        const release = bowed ? 11 : 36;
        const edge = Math.max(0, Math.min(1, t * attack, (seconds - t) * release));
        const vibrato = Math.min(1, t * 3) * Math.sin(2 * Math.PI * 5.1 * t);
        if (bowed) {
          const p = phase + 0.32 * vibrato;
          const ensemble = voice === "strings" ? 0.23 * wave(p * 1.002) + 0.23 * wave(p * 0.998) : 0;
          const tone = wave(p) + 0.34 * wave(p * 2) + 0.22 * wave(p * 3) + 0.14 * wave(p * 4) + 0.09 * wave(p * 5);
          return volume * edge * (tone + ensemble) * (0.92 + 0.08 * wave(t * 8));
        }
        if (voice === "horn" || voice === "sax") {
          const p = phase + 0.3 * vibrato;
          const tone = wave(p) + 0.3 * wave(2 * p) + 0.23 * wave(3 * p) + 0.09 * wave(5 * p);
          return volume * edge * (tone + (voice === "sax" ? 0.04 * noise() : 0));
        }
        if (voice === "upright") {
          return volume * edge * Math.exp(-t * 3.6) * (wave(phase) + 0.44 * wave(phase * 2) + 0.16 * wave(phase * 3));
        }
        // A percussive piano voice with decaying partials and slightly detuned strings.
        const body = wave(phase) + 0.21 * wave(phase * 1.0015) + 0.07 * wave(phase * 0.9985);
        const partials = 0.35 * wave(phase * 2.001) + 0.16 * wave(phase * 3.006) + 0.08 * wave(phase * 4.014);
        return volume * edge * (body * Math.exp(-t * 2.3) + partials * Math.exp(-t * 6.4));
      });
    }

    const orchestral = {
      roots: [38, 34, 41, 36, 38, 34, 43, 33],
      chords: [
        [62, 65, 69],
        [58, 62, 65],
        [60, 65, 69],
        [60, 64, 67],
        [62, 65, 69],
        [58, 62, 65],
        [55, 62, 70],
        [57, 61, 64],
      ],
      melody: [
        [69, 72, 74, 77],
        [77, 74, 72, 70],
        [69, 72, 77, 76],
        [74, 72, 67, 69],
        [74, 77, 81, 77],
        [77, 74, 70, 72],
        [74, 70, 67, 70],
        [69, 73, 76, 73],
      ],
    };
    const classical = {
      roots: [50, 45, 47, 42, 43, 50, 45, 50],
      chords: [
        [62, 66, 69],
        [61, 64, 69],
        [59, 62, 66],
        [57, 62, 66],
        [59, 62, 67],
        [57, 62, 66],
        [57, 61, 64],
        [62, 66, 69],
      ],
      melody: [
        [74, 78, 81, 78, 76, 74],
        [73, 76, 81, 79, 76, 73],
        [74, 78, 83, 81, 78, 74],
        [69, 74, 78, 76, 74, 69],
        [71, 74, 79, 78, 74, 71],
        [69, 74, 78, 81, 78, 76],
        [73, 76, 79, 76, 73, 69],
        [74, 78, 81, 78, 74, 74],
      ],
    };
    const jazz = {
      roots: [38, 43, 36, 45, 38, 43, 36, 36],
      chords: [
        [62, 65, 69, 72],
        [59, 62, 65, 69],
        [60, 64, 67, 71],
        [61, 64, 67, 71],
        [62, 65, 69, 72],
        [59, 62, 65, 69],
        [60, 64, 67, 71],
        [60, 64, 67, 69],
      ],
      melody: [
        [74, 77, 76, 72, 69],
        [71, 74, 77, 76, 74],
        [72, 76, 79, 83, 79],
        [73, 76, 79, 76, 73],
        [74, 77, 81, 79, 77],
        [74, 71, 74, 77, 71],
        [72, 76, 79, 81, 79],
        [76, 74, 72, 69, 72],
      ],
    };

    for (let bar = 0; bar < 8; bar++) {
      const start = bar * track.meter;
      if (style === "orchestral") {
        const { roots, chords, melody } = orchestral;
        [0, 2.5].forEach((position) => {
          const f = hz(roots[bar]);
          paint(0, start + position, 1.3, (t, seconds) => {
            const p = 2 * Math.PI * f * t;
            const tone = wave(p) + 0.25 * wave(p * 1.59) + 0.12 * wave(p * 2.14);
            return 0.17 * Math.exp(-t * 5) * Math.min(1, t * 1000, (seconds - t) * 30) * tone;
          });
        });
        [0, 0.75, 1.5, 2, 2.75, 3.5].forEach((position, index) => {
          playNote(1, start + position, 0.46, roots[bar] + 12 + (index % 3 === 2 ? 7 : 0), "cello", 0.09);
        });
        chords[bar].forEach((note) => playNote(2, start, 3.9, note, "strings", 0.052));
        [0, 1.5, 2.5, 3.25].forEach((position, index) => {
          const duration = [1.4, 0.9, 0.66, 0.68][index];
          playNote(3, start + position, duration, melody[bar][index], "horn", 0.09);
        });
      } else if (style === "classical") {
        const { roots, chords, melody } = classical;
        for (let eighth = 0; eighth < 6; eighth++) {
          const pianoNote = eighth === 0 ? roots[bar] : chords[bar][(eighth - 1) % 3];
          playNote(0, start + eighth * 0.5, 0.9, pianoNote, "piano", 0.09);
          playNote(3, start + eighth * 0.5, 0.47, melody[bar][eighth], "violin", 0.078);
        }
        playNote(1, start, 2.8, roots[bar], "cello", 0.095);
        [0, 1, 2].forEach((position, index) => {
          playNote(2, start + position, 0.94, chords[bar][(index + 1) % 3] - 12, "viola", 0.081);
        });
      } else {
        const { roots, chords, melody } = jazz;
        [0, 0.67, 1, 1.67, 2, 2.67, 3, 3.67].forEach((position) => {
          const accent = Math.floor(position) % 2 ? 1 : 0.45;
          paint(0, start + position, 0.27, (t, seconds) => {
            const brush = noise() - noise();
            return 0.055 * accent * brush * Math.exp(-t * 20) * Math.min(1, t * 600, (seconds - t) * 50);
          });
        });
        [0, 1, 2, 3].forEach((position, index) => {
          const note = [roots[bar], roots[bar] + 7, roots[bar] + 12, roots[(bar + 1) % 8] - 1][index];
          playNote(1, start + position, 0.92, note, "upright", 0.12);
        });
        [0.67, 1.75, 3].forEach((position) => {
          chords[bar].forEach((note) => playNote(2, start + position, 0.48, note, "piano", 0.044));
        });
        [0, 0.67, 1.67, 2.5, 3.5].forEach((position, index) => {
          playNote(3, start + position, [0.55, 0.88, 0.69, 0.88, 0.44][index], melody[bar][index], "sax", 0.095);
        });
      }
    }

    // Add short room reflections and cap combined peak levels at unity.
    const caps = [0.22, 0.17, 0.15, 0.14];
    data.forEach((samples, channel) => {
      const delay = Math.round(audio.sampleRate * (style === "jazz" ? 0.035 : 0.047));
      for (let i = length - 1; i >= delay * 2; i--) {
        samples[i] += samples[i - delay] * 0.12 + samples[i - delay * 2] * 0.07;
      }
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      const trim = Math.min(1, caps[channel] / Math.max(peak, 0.000001));
      for (let i = 0; i < length; i++) {
        samples[i] *= trim * Math.min(1, i / 128, (length - 1 - i) / 256);
      }
    });
    return buffers;
  }

  function createMeter() {
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    return { analyser, samples: new Float32Array(analyser.fftSize) };
  }

  function initialize() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error("Web Audio unavailable");
    context = new Audio();
    master.gain = context.createGain();
    master.gain.gain.value = level(master);
    master.gain.connect(context.destination);
    const splitter = context.createChannelSplitter(2);
    master.gain.connect(splitter);
    master.measurements = master.meters.map((_, index) => {
      const meter = createMeter();
      splitter.connect(meter.analyser, index);
      return meter;
    });
    channels.forEach((strip) => {
      strip.gain = context.createGain();
      strip.panner = context.createStereoPanner();
      strip.measurements = [createMeter()];
      strip.gain.gain.value = level(strip);
      strip.panner.pan.value = Number(strip.pan.value) / 100;
      strip.gain.connect(strip.measurements[0].analyser);
      strip.measurements[0].analyser.connect(strip.panner);
      strip.panner.connect(master.gain);
    });
  }

  function meterTick() {
    if (!running) return;
    strips.forEach((strip) => {
      strip.measurements.forEach(({ analyser, samples }, index) => {
        analyser.getFloatTimeDomainData(samples);
        const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
        const db = 20 * Math.log10(Math.max(peak, 0.000001));
        const cutoff = (100 * (1 - Math.max(0, Math.min(1, (db + 60) / 60)))).toFixed(1);
        strip.meters[index].style.clipPath = `inset(${cutoff}% 0 0 0)`;
      });
    });
    frame = requestAnimationFrame(meterTick);
  }

  function stop() {
    startToken++;
    running = false;
    cancelAnimationFrame(frame);
    sources.forEach((source) => {
      source.stop();
      source.disconnect();
    });
    sources = [];
    strips.forEach((strip) => strip.meters.forEach((meter) => (meter.style.clipPath = "inset(100% 0 0 0)")));
    play.textContent = "▶ Play";
    play.setAttribute("aria-pressed", "false");
    transport.textContent = "STOPPED";
    status.textContent = "Stopped";
  }

  play.addEventListener("click", async () => {
    if (running) {
      stop();
      return;
    }
    document.dispatchEvent(new Event("backstage:mix-start"));
    const token = ++startToken;
    play.disabled = true;
    trackSelect.disabled = true;
    try {
      if (!context) initialize();
      await context.resume();
      if (token !== startToken) return;
      const selected = trackSelect.value;
      if (!buffers) buffers = selected === "pop" ? createPopLoops(context) : createAlternateLoops(context, selected);
      const start = context.currentTime + 0.04;
      buffers.forEach((buffer, index) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(channels[index].gain);
        source.start(start);
        sources.push(source);
      });
      running = true;
      play.textContent = "■ Stop";
      play.setAttribute("aria-pressed", "true");
      transport.textContent = "PLAYING";
      status.textContent = `Playing · ${tracks[selected].name}`;
      meterTick();
    } catch {
      stop();
      if (context) context.close().catch(() => {});
      context = undefined;
      buffers = undefined;
      strips.forEach((strip) => {
        strip.gain = undefined;
        strip.panner = undefined;
      });
      status.textContent = "Audio could not start in this browser.";
    } finally {
      play.disabled = false;
      trackSelect.disabled = false;
    }
  });

  document.addEventListener("backstage:ear-start", () => {
    if (running || play.disabled) stop();
  });

  trackSelect.addEventListener("change", () => {
    if (running) stop();
    buffers = undefined;
    const track = tracks[trackSelect.value];
    document.querySelector("#mix-bpm").textContent = `${track.bpm} BPM`;
    document.querySelector("#mix-genre").textContent = `${track.meter}/4 · ${track.genre}`;
    channels.forEach((strip, index) => {
      const name = track.channels[index];
      strip.name.textContent = name;
      strip.fader.setAttribute("aria-label", `${name} level`);
      strip.pan.setAttribute("aria-label", `${name} pan`);
      strip.mute.setAttribute("aria-label", `Mute ${name}`);
      strip.solo.setAttribute("aria-label", `Solo ${name}`);
    });
    status.textContent = `${track.name} selected · Press Play.`;
  });

  strips.forEach((strip) => {
    strip.fader.addEventListener("input", updateAll);
    strip.mute.addEventListener("click", () => {
      toggle(strip.mute);
      updateAll();
    });
    if (strip.solo) {
      strip.solo.addEventListener("click", () => {
        toggle(strip.solo);
        updateAll();
      });
      strip.pan.addEventListener("input", updateAll);
    }
  });

  function applyScene(settings) {
    strips.forEach((strip, index) => {
      const saved = settings[index];
      strip.fader.value = saved.fader;
      strip.mute.setAttribute("aria-pressed", String(saved.mute));
      if (strip.solo) {
        strip.solo.setAttribute("aria-pressed", String(saved.solo));
        strip.pan.value = saved.pan;
      }
    });
    updateAll();
  }

  reset.addEventListener("click", () => {
    applyScene(strips.map(() => ({ fader: "-6", mute: false, solo: false, pan: "0" })));
    status.textContent = "Console reset.";
  });

  document.querySelector("#mix-store").addEventListener("click", () => {
    scene = strips.map((strip) => ({
      fader: strip.fader.value,
      mute: pressed(strip.mute),
      solo: pressed(strip.solo),
      pan: strip.pan ? strip.pan.value : "0",
    }));
    recall.disabled = false;
    status.textContent = "Scene stored for this visit.";
  });

  recall.addEventListener("click", () => {
    if (scene) applyScene(scene);
    status.textContent = "Scene recalled.";
  });

  updateAll();
  window.addEventListener("pagehide", () => {
    if (running) stop();
  });

  const input = (id) => document.getElementById(id);
  const number = (id) => input(id).valueAsNumber;
  const write = (id, value) => (input(id).textContent = value);
  const valid = (value) => Number.isFinite(value);
  function calculate() {
    const distance = number("delay-distance");
    const frequency = number("wave-frequency");
    const a = number("level-a");
    const b = number("level-b");
    const note = number("note-frequency");
    write("delay-result", valid(distance) && distance >= 0 ? `${((distance * 0.3048 * 1000) / 343).toFixed(2)} ms` : "Enter a distance");
    write(
      "wave-result",
      valid(frequency) && frequency > 0 ? `${(343 / frequency).toFixed(3)} m · ${(343 / frequency / 0.3048).toFixed(3)} ft` : "Enter a frequency"
    );
    const high = Math.max(a, b);
    const low = Math.min(a, b);
    write(
      "level-result",
      valid(a) && valid(b) ? `${(high + 10 * Math.log10(1 + Math.pow(10, (low - high) / 10))).toFixed(2)} dB SPL` : "Enter both levels"
    );
    if (valid(note) && note > 0) {
      const midi = 69 + 12 * Math.log2(note / 440);
      const nearest = Math.round(midi);
      const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
      const cents = Math.round((midi - nearest) * 100);
      write("note-result", `${names[((nearest % 12) + 12) % 12]}${Math.floor(nearest / 12) - 1} · ${cents >= 0 ? "+" : ""}${cents} cents`);
    } else {
      write("note-result", "Enter a frequency");
    }
  }

  document.querySelectorAll(".backstage-tool input").forEach((field) => field.addEventListener("input", calculate));
  calculate();

  let taps = [];
  input("tap-tempo").addEventListener("click", () => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 8) taps.shift();
    write("tap-result", taps.length >= 4 ? `${Math.round((60000 * (taps.length - 1)) / (now - taps[0]))} BPM` : `${taps.length} / 4 taps`);
  });

  ["standby", "go", "clear"].forEach((cue) => {
    input(`cue-${cue}`).addEventListener("click", () => {
      input("cue-light").dataset.state = cue;
      write("cue-light", cue.toUpperCase());
    });
  });

  const commands = new Map([
    ["help", "Try: whoami, gear, music, soundcheck, standby, go, cable, coffee, clear"],
    ["whoami", "Matthew Newman | Live audio engineer and musician | Ozark Christian College"],
    ["gear", "Dante, QLab, TheatreMix, ProPresenter, Wireless Workbench, and a lot of cable."],
    ["music", "Violin and piano. Being a musician has made me a better audio engineer."],
    ["soundcheck", "Check, one, two. Is this thing on?"],
    ["standby", "Standby audio, lights, video..."],
    ["go", "GO!"],
    ["cable", "Over, under, over, under. Never wrap it around your elbow."],
    ["coffee", "Coffee has been patched into channel 32."],
    ["panic", "Check power. Check mute. Check the patch. Then check the cable."],
  ]);

  const terminal = input("terminal-output");
  const command = input("terminal-command");
  input("terminal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const entry = command.value.trim();
    command.value = "";
    if (!entry) return;
    const key = entry.toLowerCase();
    if (key === "clear") {
      terminal.textContent = "";
    } else {
      const response = commands.get(key) || 'Command not found. Type "help".';
      terminal.textContent = (terminal.textContent + `\nmatthew@backstage:~$ ${entry}\n${response}`).slice(-8000);
    }
    terminal.scrollTop = terminal.scrollHeight;
    command.focus();
  });
})();
