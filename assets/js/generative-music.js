(() => {
  const engine = globalThis.GenerativeMusic;
  const byId = (id) => document.getElementById(id);
  const field = (id) => byId(`music-${id}`);
  const start = field("start");
  const standby = field("standby");
  const end = field("end");
  const fade = field("fade");
  const stop = field("stop");
  const state = field("state");
  const status = field("status");
  const exportButton = field("export");
  const cancel = field("cancel");
  const progress = field("progress");
  const download = field("download");
  const exportStatus = field("export-status");
  const layers = ["drums", "bass", "harmony", "melody"];
  let context;
  let gain;
  let analyser;
  let analyserSamples;
  let composer;
  let room;
  let liveConfig;
  let liveSamples;
  let playing = false;
  let starting = false;
  let generation = 0;
  let mode = "play";
  let nextTime = 0;
  let began = 0;
  let fadeAt = 0;
  let lastScheduled = false;
  let scheduled = [];
  let timer;
  let animation;
  let worker;
  let exportUrl;
  let exportChunks = [];

  const value = (id) => Number(field(id).value);
  const masterLevel = () => value("volume") / 100;
  const seed = () => {
    const random = new Uint32Array(1);
    crypto.getRandomValues(random);
    return random[0];
  };
  const settings = () => ({
    style: field("style").value,
    lead: field("lead").value,
    space: value("space") / 100,
    trim: value("trim"),
    key: value("key"),
    tempo: value("tempo"),
    energy: value("energy") / 100,
    variation: value("variation") / 100,
    volume: masterLevel(),
    layers: Object.fromEntries(layers.map((layer) => [layer, field(layer).checked])),
  });

  function refreshLeads() {
    const choices = engine.leads[field("style").value];
    field("lead").replaceChildren(...Object.entries(choices).map(([id, label]) => new Option(label, id)));
  }

  function refreshSettings() {
    const style = engine.styles[field("style").value];
    field("tempo-value").textContent = `${value("tempo")} BPM`;
    const trim = value("trim");
    field("trim-value").textContent = `${trim > 0 ? "+" : ""}${trim} dB`;
    ["energy", "variation", "space", "volume"].forEach((id) => (field(`${id}-value`).textContent = `${value(id)}%`));
    field("musical-info").textContent = `${style.name} · ${value("tempo")} BPM · ${engine.keyName(value("key"))}`;
    layers.forEach((layer, index) => (field(`${layer}-label`).textContent = style.voices[index]));
    field("melody-label").textContent = field("lead").selectedOptions[0].textContent + " melody";
    if (context && gain && playing && mode !== "fading") gain.gain.setTargetAtTime(masterLevel(), context.currentTime, 0.08);
  }

  function refreshButtons() {
    const active = playing || starting;
    start.disabled = active || !!worker;
    ["style", "lead", "key", "tempo"].forEach((id) => (field(id).disabled = active));
    standby.disabled = !playing || mode === "ending" || mode === "fading";
    end.disabled = !playing || mode === "ending" || mode === "fading";
    fade.disabled = !playing || mode === "fading";
    stop.disabled = !active;
    exportButton.disabled = active || !!worker;
    cancel.disabled = !worker;
    field("duration").disabled = !!worker;
    standby.textContent = mode === "standby" ? "Resume music" : "Standby";
    standby.setAttribute("aria-pressed", String(mode === "standby"));
  }

  function setState(name, label) {
    state.dataset.state = name;
    state.textContent = label;
  }

  function clock(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor(whole / 60) % 60;
    const remainder = whole % 60;
    return `${hours ? hours + ":" : ""}${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  function finish(message) {
    generation++;
    playing = false;
    starting = false;
    mode = "play";
    clearInterval(timer);
    cancelAnimationFrame(animation);
    scheduled.forEach(({ source }) => {
      try {
        source.stop();
      } catch {
        // It may already have completed.
      }
      source.disconnect();
    });
    scheduled = [];
    if (context && gain) {
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.value = 0;
    }
    setState("stopped", "STOPPED");
    field("meter").style.clipPath = "inset(0 100% 0 0)";
    field("level").textContent = "−∞ dBFS";
    status.textContent = message;
    refreshButtons();
  }

  function initializeAudio() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error("Web Audio unavailable");
    context = new Audio();
    gain = context.createGain();
    analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyserSamples = new Float32Array(analyser.fftSize);
    gain.gain.value = 0;
    gain.connect(analyser);
    analyser.connect(context.destination);
    context.addEventListener("statechange", () => {
      if (playing && context.state !== "running") status.textContent = "Audio is suspended by the browser or system. Check your audio device.";
      if (playing && context.state === "running" && mode === "play") status.textContent = "Generating continuous music.";
    });
  }

  function scheduleMeasure(measure) {
    const rendered = engine.renderBar(measure, context.sampleRate, liveConfig.tempo, room, liveSamples);
    const buffer = context.createBuffer(2, rendered.left.length, context.sampleRate);
    buffer.copyToChannel(rendered.left, 0);
    buffer.copyToChannel(rendered.right, 1);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    const begins = nextTime;
    const finishes = begins + buffer.duration;
    const token = generation;
    const entry = { source, begins, finishes, measure };
    scheduled.push(entry);
    source.onended = () => {
      source.disconnect();
      scheduled = scheduled.filter((item) => item !== entry);
      if (playing && token === generation && measure.final && mode !== "fading") {
        field("phrase").textContent = "Resolved";
        finish("Musical ending complete.");
      }
    };
    source.start(begins);
    if (mode === "fading" && finishes > fadeAt) source.stop(fadeAt);
    nextTime = finishes;
  }

  function tick() {
    if (!playing || context.state !== "running") return;
    const now = context.currentTime;
    if (mode === "fading" && now >= fadeAt) {
      finish("Fade complete.");
      return;
    }
    if (lastScheduled) return;
    if (nextTime < now + 0.01) {
      // A suspended or heavily throttled tab may have missed a scheduled measure.
      nextTime = now + 0.08;
      status.textContent = "Playback resumed after a browser scheduling interruption. Use a WAV export for show-critical playback.";
    }
    try {
      while (nextTime < now + 5 && !lastScheduled && (mode !== "fading" || nextTime < fadeAt)) {
        const current = settings();
        const measure = composer.next(current, mode === "ending" ? "end" : mode === "standby" ? "standby" : "play");
        scheduleMeasure(measure);
        if (measure.final) lastScheduled = true;
      }
    } catch {
      finish("Music generation could not continue in this browser.");
    }
  }

  function animate() {
    if (!playing) return;
    const now = context.currentTime;
    field("clock").textContent = clock(now - began);
    const active = scheduled.find((item) => item.begins <= now && item.finishes > now);
    if (active) {
      field("phrase").textContent = active.measure.phrase;
      field("chord").textContent = `${active.measure.chord} · Measure ${active.measure.index + 1}`;
    }
    analyser.getFloatTimeDomainData(analyserSamples);
    const peak = analyserSamples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    const db = 20 * Math.log10(Math.max(peak, 0.000001));
    field("meter").style.clipPath = `inset(0 ${(100 * (1 - Math.max(0, Math.min(1, (db + 60) / 60)))).toFixed(1)}% 0 0)`;
    field("level").textContent = db < -60 ? "−∞ dBFS" : `${db.toFixed(1)} dBFS`;
    animation = requestAnimationFrame(animate);
  }

  start.addEventListener("click", async () => {
    if (playing || starting || worker) return;
    liveConfig = settings();
    if (!Object.values(liveConfig.layers).some(Boolean)) {
      status.textContent = "Enable at least one instrument first.";
      return;
    }
    starting = true;
    const token = ++generation;
    refreshButtons();
    try {
      if (!context) initializeAudio();
      await context.resume();
      if (token !== generation) return;
      status.textContent = "Loading recorded instruments…";
      liveSamples = await globalThis.GenerativeSamples.load(liveConfig.style, context, liveConfig.lead);
      if (token !== generation) return;
      composer = engine.createComposer(liveConfig, seed());
      room = engine.createRoom(context.sampleRate);
      mode = "play";
      playing = true;
      starting = false;
      lastScheduled = false;
      began = context.currentTime + 0.09;
      nextTime = began;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(0, context.currentTime);
      gain.gain.linearRampToValueAtTime(masterLevel(), began + 0.008);
      setState("playing", "PLAYING");
      status.textContent = "Generating continuous music.";
      refreshButtons();
      tick();
      if (playing) {
        timer = setInterval(tick, 180);
        animate();
      }
    } catch {
      if (token === generation) finish("Audio or recorded instruments could not load. Check the connection and try again.");
    }
  });

  standby.addEventListener("click", () => {
    if (!playing || mode === "ending" || mode === "fading") return;
    mode = mode === "standby" ? "play" : "standby";
    setState(mode === "standby" ? "standby" : "playing", mode === "standby" ? "STANDBY" : "PLAYING");
    status.textContent = mode === "standby" ? "Arrangement will thin out over the next few seconds." : "Returning to the full arrangement.";
    refreshButtons();
  });

  end.addEventListener("click", () => {
    if (!playing || lastScheduled || mode === "fading") return;
    mode = "ending";
    setState("ending", "ENDING");
    status.textContent = "Finishing the queued measures, then resolving to the tonic.";
    refreshButtons();
    tick();
  });

  fade.addEventListener("click", () => {
    if (!playing || mode === "fading") return;
    mode = "fading";
    fadeAt = context.currentTime + 5;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
    gain.gain.linearRampToValueAtTime(0, fadeAt);
    scheduled.forEach(({ source, finishes }) => {
      if (finishes > fadeAt) source.stop(fadeAt);
    });
    setState("ending", "FADING");
    status.textContent = "Fading out over five seconds.";
    refreshButtons();
  });

  stop.addEventListener("click", () => finish("Stopped."));
  field("style").addEventListener("change", () => {
    refreshLeads();
    field("tempo").value = engine.styles[field("style").value].bpm;
    refreshSettings();
  });
  ["lead", "key", "tempo", "energy", "variation", "trim", "space", "volume"].forEach((id) => field(id).addEventListener("input", refreshSettings));

  function clearDownload() {
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = undefined;
    download.hidden = true;
    download.removeAttribute("href");
  }

  function cancelExport(message) {
    if (worker) worker.terminate();
    worker = undefined;
    exportChunks = [];
    progress.hidden = true;
    refreshButtons();
    exportStatus.textContent = message;
  }

  function wavHeader(frames, sampleRate) {
    const header = new ArrayBuffer(44);
    const view = new DataView(header);
    const string = (offset, text) => Array.from(text).forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
    const bytes = frames * 4;
    string(0, "RIFF");
    view.setUint32(4, bytes + 36, true);
    string(8, "WAVE");
    string(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    string(36, "data");
    view.setUint32(40, bytes, true);
    return header;
  }

  exportButton.addEventListener("click", async () => {
    if (playing || starting || worker) return;
    const config = settings();
    if (!Object.values(config.layers).some(Boolean) || config.volume === 0) {
      exportStatus.textContent = "Enable at least one instrument and raise the output level before exporting.";
      return;
    }
    clearDownload();
    progress.value = 0;
    progress.hidden = false;
    exportChunks = [];
    const minutes = value("duration");
    let activeWorker;
    try {
      worker = new Worker(byId("generative-player").dataset.exportWorker);
      activeWorker = worker;
      refreshButtons();
      exportStatus.textContent = `Rendering approximately ${minutes} minute${minutes === 1 ? "" : "s"}. Keep this tab open.`;
      worker.addEventListener("message", ({ data }) => {
        if (worker !== activeWorker) return;
        if (data.type === "chunk") {
          exportChunks.push(data.buffer);
          progress.value = data.percent;
          exportStatus.textContent = `Rendering audio · ${Math.floor(data.percent)}%`;
        } else if (data.type === "done") {
          try {
            const blob = new Blob([wavHeader(data.frames, data.sampleRate), ...exportChunks], { type: "audio/wav" });
            exportUrl = URL.createObjectURL(blob);
            download.href = exportUrl;
            download.download = `walk-in-${config.style}-${Math.round(data.frames / data.sampleRate)}s.wav`;
            download.hidden = false;
            cancelExport(`WAV ready · ${clock(data.frames / data.sampleRate)} · stereo 44.1 kHz, 16-bit · ${(blob.size / 1048576).toFixed(1)} MiB.`);
          } catch {
            cancelExport("The browser ran out of memory while preparing the WAV. Try a shorter duration.");
          }
        } else if (data.type === "error") {
          cancelExport("Rendering failed. Try a shorter duration or a different browser.");
        }
      });
      worker.addEventListener("error", () => {
        if (worker === activeWorker) cancelExport("The export worker could not start in this browser.");
      });
      exportStatus.textContent = "Loading recorded instruments for export…";
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const decoder = context || new Offline(1, 1, 44100);
      const samples = await globalThis.GenerativeSamples.load(config.style, decoder, config.lead);
      if (worker !== activeWorker) return;
      worker.postMessage({ config, seed: seed(), minutes, samples });
    } catch {
      if (worker === activeWorker) cancelExport("WAV export or recorded instruments could not load. Check the connection and try again.");
    }
  });

  cancel.addEventListener("click", () => cancelExport("Export canceled."));
  field("duration").addEventListener("change", () => {
    clearDownload();
    const minutes = value("duration");
    exportStatus.textContent =
      minutes === 30
        ? "30-minute stereo WAV exports use roughly 300 MiB of memory. A desktop browser is recommended."
        : "Exports use the current settings, output level, and a new arrangement.";
  });

  window.addEventListener("pagehide", () => {
    if (playing || starting) finish("Stopped.");
    if (worker) cancelExport("Export canceled.");
    clearDownload();
  });
  refreshLeads();
  refreshSettings();
  refreshButtons();
})();
