(() => {
  const play = document.querySelector("#mix-play");
  const reset = document.querySelector("#mix-reset");
  const status = document.querySelector("#mix-status");
  const strips = Array.from(document.querySelectorAll(".backstage-channel")).map((element) => ({
    fader: element.querySelector("input"),
    mute: element.querySelector("button"),
    output: element.querySelector("output"),
    meter: element.querySelector(".backstage-meter span"),
  }));
  let context;
  let buffers;
  let sources = [];
  let running = false;
  let frame = 0;

  const level = (strip) => {
    const db = Number(strip.fader.value);
    return strip.mute.getAttribute("aria-pressed") === "true" || db === -60 ? 0 : Math.pow(10, db / 20);
  };

  const update = (strip) => {
    const db = Number(strip.fader.value);
    strip.output.textContent = db === -60 ? "−∞ dB" : `${db} dB`;
    if (context && strip.gain) strip.gain.gain.setTargetAtTime(level(strip), context.currentTime, 0.015);
  };

  // A short, original four-bar synth pattern. All audio is generated locally.
  function createLoops(audio) {
    const beat = 0.5;
    const seconds = 8;
    const length = Math.round(seconds * audio.sampleRate);
    const notes = [48, 48, 55, 48, 45, 45, 52, 45, 53, 53, 60, 53, 55, 55, 62, 55];
    const chords = [
      [60, 64, 67],
      [57, 60, 64],
      [53, 57, 60],
      [55, 59, 62],
    ];
    const melody = [72, 76, 79, 76, 69, 72, 76, 72, 69, 72, 77, 72, 71, 74, 79, 74];
    const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
    let seed = 137;

    return Array.from({ length: 4 }, (_, channel) => {
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const t = i / audio.sampleRate;
        const index = Math.min(15, Math.floor(t / beat));
        const local = t % beat;
        const eighth = t % (beat / 2);
        let sample = 0;
        if (channel === 0) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          const noise = (seed / 4294967296) * 2 - 1;
          const kick = index % 2 === 0 ? Math.sin(2 * Math.PI * (45 * local + 3 * (1 - Math.exp(-local * 35)))) * Math.exp(-17 * local) : 0;
          const snare = index % 4 === 1 || index % 4 === 3 ? noise * Math.exp(-26 * local) : 0;
          const hat = noise * Math.exp(-85 * eighth);
          sample = 0.17 * kick + 0.09 * snare + 0.028 * hat;
        } else if (channel === 1) {
          const phase = 2 * Math.PI * hz(notes[index] - 12) * local;
          const env = Math.min(1, local * 100, (beat - local) * 30) * Math.exp(-2 * local);
          sample = 0.17 * env * (Math.sin(phase) + 0.2 * Math.sin(phase * 2));
        } else if (channel === 2) {
          const chordTime = t % 2;
          const env = Math.min(1, chordTime * 15, (2 - chordTime) * 15) * Math.exp(-0.8 * chordTime);
          sample = 0.055 * env * chords[Math.floor(t / 2)].reduce((sum, note) => sum + Math.sin(2 * Math.PI * hz(note) * chordTime), 0);
        } else {
          const phase = 2 * Math.PI * hz(melody[index]) * local;
          const env = Math.min(1, local * 80, (beat - local) * 25) * Math.exp(-8 * local);
          sample = 0.11 * env * (Math.sin(phase) + 0.16 * Math.sin(phase * 3));
        }
        // A short fade at the loop boundary prevents clicks.
        samples[i] = sample * Math.min(1, i / 128, (length - 1 - i) / 128);
      }
      return buffer;
    });
  }

  function initialize() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error("Web Audio unavailable");
    context = new Audio();
    buffers = createLoops(context);
    strips.forEach((strip) => {
      strip.gain = context.createGain();
      strip.analyser = context.createAnalyser();
      strip.analyser.fftSize = 512;
      strip.samples = new Float32Array(strip.analyser.fftSize);
      strip.gain.gain.value = level(strip);
      strip.gain.connect(strip.analyser);
    });
    const master = strips[strips.length - 1];
    strips.slice(0, -1).forEach((strip) => strip.analyser.connect(master.gain));
    master.analyser.connect(context.destination);
  }

  function meterTick() {
    if (!running) return;
    strips.forEach((strip) => {
      strip.analyser.getFloatTimeDomainData(strip.samples);
      const peak = strip.samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
      const db = 20 * Math.log10(Math.max(peak, 0.000001));
      strip.meter.style.setProperty("--level", Math.max(0, Math.min(1, (db + 60) / 60)).toFixed(3));
    });
    frame = requestAnimationFrame(meterTick);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(frame);
    sources.forEach((source) => {
      source.stop();
      source.disconnect();
    });
    sources = [];
    strips.forEach((strip) => strip.meter.style.setProperty("--level", "0"));
    play.textContent = "Play";
    status.textContent = "Stopped";
  }

  play.addEventListener("click", async () => {
    if (running) {
      stop();
      return;
    }
    play.disabled = true;
    try {
      if (!context) initialize();
      await context.resume();
      const start = context.currentTime + 0.04;
      buffers.forEach((buffer, index) => {
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(strips[index].gain);
        source.start(start);
        sources.push(source);
      });
      running = true;
      play.textContent = "Stop";
      status.textContent = "Playing · Mix the channels or mute individual tracks.";
      meterTick();
    } catch {
      stop();
      if (context) context.close().catch(() => {});
      context = undefined;
      strips.forEach((strip) => (strip.gain = undefined));
      status.textContent = "Audio could not start in this browser.";
    } finally {
      play.disabled = false;
    }
  });

  strips.forEach((strip) => {
    strip.fader.addEventListener("input", () => update(strip));
    strip.mute.addEventListener("click", () => {
      const muted = strip.mute.getAttribute("aria-pressed") === "true";
      strip.mute.setAttribute("aria-pressed", String(!muted));
      update(strip);
    });
  });

  reset.addEventListener("click", () => {
    strips.forEach((strip) => {
      strip.fader.value = "-6";
      strip.mute.setAttribute("aria-pressed", "false");
      update(strip);
    });
  });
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

  const commands = new Map([
    ["help", "Try: whoami, gear, music, faith, soundcheck, clear"],
    ["whoami", "Matthew Newman | Live audio engineer and musician | Ozark Christian College"],
    ["gear", "Dante, QLab, TheatreMix, ProPresenter, Wireless Workbench, and a lot of cable."],
    ["music", "Violin and piano. Being a musician has made me a better audio engineer."],
    ["faith", "The goal: remove distractions so people can focus on what is happening on stage and, in ministry, engage with the Gospel."],
    ["soundcheck", "Check, one, two. Is this thing on?"],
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
