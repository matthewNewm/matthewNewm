(() => {
  const play = document.querySelector("#mix-play");
  const reset = document.querySelector("#mix-reset");
  const status = document.querySelector("#mix-status");
  const transport = document.querySelector("#mix-transport");
  const recall = document.querySelector("#mix-recall");
  const trackSelect = document.querySelector("#mix-track");
  const tracks = {
    pop: { name: "Soundcheck Pop", bpm: 132, genre: "SYNTH POP" },
    funk: { name: "Pocket Funk", bpm: 112, genre: "FUNK" },
    house: { name: "After Hours House", bpm: 124, genre: "HOUSE" },
    chill: { name: "Late Night Lo-fi", bpm: 84, genre: "LO-FI" },
  };
  const strips = Array.from(document.querySelectorAll(".backstage-channel")).map((element) => ({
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

  // Distinct drum patterns, chord progressions, bass lines and melodies for the other sessions.
  function createAlternateLoops(audio, style) {
    const beat = 60 / tracks[style].bpm;
    const length = Math.round(beat * 32 * audio.sampleRate);
    const buffers = Array.from({ length: 4 }, () => audio.createBuffer(1, length, audio.sampleRate));
    const data = buffers.map((buffer) => buffer.getChannelData(0));
    const arrangements = {
      funk: {
        roots: [38, 38, 43, 43, 36, 36, 45, 43],
        chords: [
          [62, 65, 69, 72],
          [62, 65, 69, 74],
          [59, 62, 65, 67],
          [59, 62, 65, 69],
          [60, 64, 67, 71],
          [60, 64, 67, 74],
          [61, 64, 67, 69],
          [59, 62, 65, 67],
        ],
        melody: [
          [74, 77, 81, 79],
          [77, 74, 72, 74],
          [79, 77, 74, 71],
          [74, 77, 79, 81],
          [76, 79, 83, 79],
          [76, 74, 72, 76],
          [73, 76, 79, 81],
          [79, 77, 74, 71],
        ],
        kick: [0, 0.75, 2, 2.75, 3.5],
        snare: [1, 3],
        bass: [
          [0, 0.38, 0],
          [0.75, 0.2, 12],
          [1.25, 0.22, 7],
          [1.75, 0.2, 0],
          [2, 0.4, 0],
          [2.75, 0.2, 7],
          [3.25, 0.2, 10],
          [3.75, 0.22, 12],
        ],
        keys: [
          [0.5, 0.2],
          [1.25, 0.2],
          [2.5, 0.2],
          [3.25, 0.22],
        ],
        lead: [
          [0.25, 0.43],
          [1.5, 0.25],
          [2.25, 0.45],
          [3.5, 0.3],
        ],
      },
      house: {
        roots: [44, 40, 47, 42, 44, 40, 47, 42],
        chords: [
          [56, 59, 63, 66],
          [52, 56, 59, 63],
          [59, 63, 66, 71],
          [54, 58, 61, 66],
          [56, 59, 63, 68],
          [52, 56, 59, 64],
          [59, 63, 66, 73],
          [54, 58, 61, 68],
        ],
        melody: [
          [68, 71, 75, 78],
          [76, 75, 71, 68],
          [71, 75, 78, 83],
          [78, 73, 70, 73],
          [75, 78, 80, 83],
          [80, 76, 75, 71],
          [71, 73, 75, 78],
          [78, 75, 73, 70],
        ],
        kick: [0, 1, 2, 3],
        snare: [1, 3],
        bass: [
          [0.5, 0.42, 0],
          [1.5, 0.42, 0],
          [2.5, 0.42, 12],
          [3.5, 0.42, 0],
        ],
        keys: [
          [0, 0.35],
          [1.5, 0.28],
          [2.5, 0.28],
          [3, 0.65],
        ],
        lead: [
          [0.25, 0.22],
          [0.75, 0.22],
          [2.25, 0.22],
          [3.25, 0.52],
        ],
      },
      chill: {
        roots: [41, 38, 43, 36, 41, 38, 43, 36],
        chords: [
          [53, 57, 60, 64],
          [50, 53, 57, 60],
          [55, 58, 62, 65],
          [48, 52, 55, 58],
          [53, 57, 60, 67],
          [50, 53, 57, 64],
          [55, 58, 62, 69],
          [48, 52, 55, 62],
        ],
        melody: [
          [69, 72, 76, 74],
          [65, 69, 72, 69],
          [70, 74, 77, 74],
          [67, 70, 72, 76],
          [72, 76, 79, 76],
          [69, 72, 74, 69],
          [70, 74, 77, 79],
          [76, 74, 72, 67],
        ],
        kick: [0, 1.75, 2.5],
        snare: [1, 3],
        bass: [
          [0, 1.5, 0],
          [1.75, 0.5, 7],
          [2.5, 1.25, 0],
        ],
        keys: [
          [0, 2.6],
          [2.75, 1.1],
        ],
        lead: [
          [0.5, 0.65],
          [1.5, 0.4],
          [2.25, 0.55],
          [3.25, 0.6],
        ],
      },
    };
    const arrangement = arrangements[style];
    const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
    const cycle = (frequency, t) => 2 * Math.PI * frequency * t;
    const envelope = (t, duration, attack, decay) => Math.max(0, Math.min(1, t * attack, (duration - t) * 100)) * Math.exp(-t * decay);
    let seed = 1297;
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

    for (let bar = 0; bar < 8; bar++) {
      const start = bar * 4;
      arrangement.kick.forEach((position) => {
        paint(0, start + position, 0.48, (t, duration) => {
          const phase = 2 * Math.PI * (48 * t + 2.5 * (1 - Math.exp(-t * 45)));
          return 0.22 * Math.sin(phase) * envelope(t, duration, 900, style === "house" ? 14 : 23);
        });
      });
      arrangement.snare.forEach((position) => {
        paint(0, start + position, 0.32, (t, duration) => {
          const combined = noise() * 0.8 + Math.sin(cycle(180, t)) * 0.2;
          return 0.115 * combined * envelope(t, duration, 1000, style === "chill" ? 30 : 21);
        });
      });
      for (let tick = 0; tick < 8; tick++) {
        const swing = style === "chill" && tick % 2 ? 0.08 : 0;
        const accent = tick % 2 ? 1 : 0.45;
        paint(0, start + tick / 2 + swing, 0.23, (t, duration) => {
          const sizzle = noise() - noise();
          return 0.025 * accent * sizzle * envelope(t, duration, 1300, tick % 2 ? 35 : 85);
        });
      }
      arrangement.bass.forEach(([position, duration, interval]) => {
        const frequency = hz(arrangement.roots[bar] + interval);
        paint(1, start + position, duration, (t, seconds) => {
          const phase = cycle(frequency, t);
          const harmonic = style === "funk" ? 0.38 : style === "house" ? 0.25 : 0.12;
          return 0.18 * envelope(t, seconds, 140, style === "chill" ? 1.5 : 4) * (Math.sin(phase) + harmonic * Math.sin(phase * 2));
        });
      });
      arrangement.keys.forEach(([position, duration]) => {
        paint(2, start + position, duration, (t, seconds) => {
          const env = envelope(t, seconds, style === "chill" ? 35 : 180, style === "chill" ? 1.1 : 12);
          const chord = arrangement.chords[bar].reduce((sum, note) => {
            const phase = cycle(hz(note), t);
            return sum + Math.sin(phase) + 0.2 * Math.sin(phase * 2 + 0.6 * Math.sin(phase));
          }, 0);
          return 0.045 * env * chord;
        });
      });
      arrangement.lead.forEach(([position, duration], index) => {
        const frequency = hz(arrangement.melody[bar][index]);
        paint(3, start + position, duration, (t, seconds) => {
          const phase = cycle(frequency, t);
          const env = envelope(t, seconds, 160, style === "chill" ? 4 : 10);
          const tone = Math.sin(phase + 0.4 * Math.sin(phase * 2)) + 0.18 * Math.sin(phase * 3);
          return 0.14 * env * tone;
        });
      });
    }

    // Keep each stem within a conservative peak budget, even with every fader at unity.
    const caps = [0.25, 0.17, 0.15, 0.13];
    data.forEach((samples, channel) => {
      const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      const trim = Math.min(1, caps[channel] / Math.max(peak, 0.000001));
      for (let i = 0; i < length; i++) {
        samples[i] *= trim * Math.min(1, i / 128, (length - 1 - i) / 128);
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
    document.querySelector("#mix-genre").textContent = `4/4 · ${track.genre}`;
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
