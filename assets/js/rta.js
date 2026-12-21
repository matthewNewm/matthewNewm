(() => {
  "use strict";
  const MIN_HZ = 20;
  const MAX_HZ = 20000;
  const db = (power) => 10 * Math.log10(Math.max(power, 1e-15));
  const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

  // One-sided RMS power spectrum using a Hann window and energy normalization.
  // Summing its bins yields the window-weighted mean-square input.
  function makeFFT(n) {
    const window = new Float64Array(n);
    const reverse = new Uint32Array(n);
    const real = new Float64Array(n);
    const imag = new Float64Array(n);
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    let energy = 0;
    for (let i = 0; i < n; i++) {
      window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
      energy += window[i] * window[i];
      reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * (n >> 1));
    }
    for (let i = 0; i < n / 2; i++) {
      cos[i] = Math.cos((-2 * Math.PI * i) / n);
      sin[i] = Math.sin((-2 * Math.PI * i) / n);
    }
    const power = new Float64Array(n / 2 + 1);
    return (samples) => {
      for (let i = 0; i < n; i++) {
        real[reverse[i]] = samples[i] * window[i];
        imag[reverse[i]] = 0;
      }
      for (let size = 2; size <= n; size *= 2) {
        const half = size / 2;
        const step = n / size;
        for (let start = 0; start < n; start += size) {
          for (let j = 0; j < half; j++) {
            const a = start + j;
            const b = a + half;
            const tr = real[b] * cos[j * step] - imag[b] * sin[j * step];
            const ti = real[b] * sin[j * step] + imag[b] * cos[j * step];
            real[b] = real[a] - tr;
            imag[b] = imag[a] - ti;
            real[a] += tr;
            imag[a] += ti;
          }
        }
      }
      for (let i = 0; i <= n / 2; i++) {
        power[i] = ((i === 0 || i === n / 2 ? 1 : 2) * (real[i] ** 2 + imag[i] ** 2)) / (n * energy);
      }
      return power;
    };
  }

  // Integrate fractional-octave band power, proportionally splitting boundary bins.
  // Nominal centers are referenced to 1 kHz, with exact base-2 spacing.
  function makeBands(parts, hzPerBin, maxHz) {
    const bands = [];
    for (let k = Math.floor(parts * Math.log2(MIN_HZ / 1000)); k <= Math.ceil(parts * Math.log2(maxHz / 1000)); k++) {
      const center = 1000 * 2 ** (k / parts);
      const low = Math.max(MIN_HZ, center * 2 ** (-0.5 / parts));
      const high = Math.min(maxHz, center * 2 ** (0.5 / parts));
      if (high <= low) continue;
      bands.push({ hz: center, low, high, start: Math.max(1, Math.floor(low / hzPerBin - 0.5)), end: Math.ceil(high / hzPerBin + 0.5) });
    }
    return bands;
  }
  function bandPower(band, powers, spacing) {
    let sum = 0;
    for (let i = band.start; i <= band.end && i < powers.length; i++) {
      const fraction = Math.max(0, Math.min(band.high, (i + 0.5) * spacing) - Math.max(band.low, (i - 0.5) * spacing)) / spacing;
      sum += powers[i] * fraction;
    }
    return sum;
  }
  function dominant(powers, spacing, maxHz) {
    let index = -1;
    let highest = 0;
    for (let i = Math.max(1, Math.ceil(MIN_HZ / spacing)); i <= Math.min(powers.length - 2, Math.floor(maxHz / spacing)); i++) {
      if (powers[i] > highest) {
        highest = powers[i];
        index = i;
      }
    }
    if (index < 0 || db(highest) < -100) return null;
    const left = db(powers[index - 1]);
    const center = db(powers[index]);
    const right = db(powers[index + 1]);
    const curvature = left - 2 * center + right;
    const offset = curvature < 0 ? clamp((0.5 * (left - right)) / curvature, -0.5, 0.5) : 0;
    return (index + offset) * spacing;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { makeFFT, makeBands, bandPower, dominant };
    return;
  }

  const $ = (id) => document.getElementById("rta-" + id);
  const canvas = $("canvas");
  const ctx = canvas.getContext("2d");
  const settings = ["mode", "fft", "average", "floor"];
  let context = null;
  let stream = null;
  let analyser = null;
  let source = null;
  let state = "idle";
  let generation = 0;
  let frozen = false;
  let sampleRate = 48000;
  let n = 16384;
  let samples, fft, averaged, bands, trace, peaks;
  let lastFrame = 0;
  let pointer = null;
  let demoOffset = 0;
  let hasData = false;
  let lastClip = 0;
  const maxHz = () => Math.min(MAX_HZ, sampleRate / 2);
  const hzText = (hz) => (hz >= 1000 ? (hz / 1000).toFixed(2) + " kHz" : hz.toFixed(1) + " Hz");
  const levelText = (value) => (value <= -149 ? "−∞" : value.toFixed(1)) + " dBFS";
  const pressed = (id) => $(id).getAttribute("aria-pressed") === "true";
  function setPressed(id, value) {
    $(id).setAttribute("aria-pressed", String(value));
  }

  function resetSpectrum() {
    n = Number($("fft").value);
    if (analyser) analyser.fftSize = n;
    samples = new Float32Array(n);
    fft = makeFFT(n);
    averaged = null;
    const spacing = sampleRate / n;
    bands = Number($("mode").value) ? makeBands(Number($("mode").value), spacing, maxHz()) : null;
    trace = [];
    peaks = [];
    hasData = false;
    $("dominant").textContent = "— Hz";
    $("resolution").textContent = state !== "idle" ? spacing.toFixed(2) + " Hz" : "— Hz";
    $("units").textContent = bands ? "Integrated band RMS · dBFS" : "Per-bin RMS · dBFS";
    $("export").disabled = true;
  }

  function setFrozen(value) {
    frozen = value;
    setPressed("freeze", value);
    $("freeze").textContent = value ? "Resume" : "Freeze";
    for (const name of ["fft", "mode", "average"]) $(name).disabled = value;
    if (value) $("status").textContent = "Frozen · input still active";
    else if (state === "mic") $("status").textContent = "Live microphone";
    else if (state === "demo") $("status").textContent = "Silent demo · synthetic input";
  }

  function updateButtons() {
    $("start").textContent = state === "mic" ? "Stop microphone" : state === "starting" ? "Cancel" : "Start microphone";
    setPressed("demo", state === "demo");
    $("freeze").disabled = state !== "mic" && state !== "demo";
    $("device").disabled = state === "starting";
    $("empty").hidden = hasData || state === "mic" || state === "demo";
  }

  async function listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default"
      );
      const current = $("device").value;
      $("device").replaceChildren(new Option("Default microphone", ""));
      inputs.forEach((device, i) => $("device").add(new Option(device.label || "Audio input " + (i + 1), device.deviceId)));
      if (inputs.some((d) => d.deviceId === current)) $("device").value = current;
    } catch {
      // Device permissions and labels vary by browser.
    }
  }

  function stop(keepTrace = true) {
    generation++;
    stream?.getTracks().forEach((track) => track.stop());
    try {
      source?.disconnect();
      analyser?.disconnect();
    } catch {}
    if (context) context.close().catch(() => {});
    stream = context = analyser = source = null;
    state = "idle";
    setFrozen(false);
    $("status").textContent = "Microphone off";
    $("processing").textContent = "";
    $("clip").hidden = true;
    lastClip = 0;
    if (!keepTrace) {
      resetSpectrum();
      $("rms").textContent = $("level").textContent = "— dBFS";
    }
    updateButtons();
    draw();
  }

  async function startMic() {
    if (state === "mic" || state === "starting") {
      stop();
      return;
    }
    stop(false);
    if (!navigator.mediaDevices?.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) {
      $("status").textContent = "Microphone access requires HTTPS and a supported browser.";
      return;
    }
    state = "starting";
    updateButtons();
    $("status").textContent = "Waiting for microphone permission…";
    const request = generation;
    try {
      const deviceId = $("device").value;
      // Create/resume the context during the click, before waiting for permission.
      const audio = new (window.AudioContext || window.webkitAudioContext)();
      context = audio;
      await audio.resume();
      const captured = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          channelCount: { ideal: 1 },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
      if (request !== generation) {
        captured.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = captured;
      source = audio.createMediaStreamSource(stream);
      analyser = audio.createAnalyser();
      // No connection to the output: this is analysis only, not monitoring.
      source.connect(analyser);
      sampleRate = audio.sampleRate;
      state = "mic";
      resetSpectrum();
      const track = stream.getAudioTracks()[0];
      const actual = track.getSettings();
      const processing = ["echoCancellation", "noiseSuppression", "autoGainControl"];
      const enabled = processing.filter((key) => actual[key] === true);
      const unknown = processing.filter((key) => typeof actual[key] !== "boolean");
      $("processing").textContent =
        sampleRate / 1000 +
        " kHz · " +
        (enabled.length
          ? "Warning: input processing active"
          : unknown.length
            ? "Input processing not fully verifiable"
            : "Browser input processing off");
      $("status").textContent = "Live microphone";
      track.addEventListener("ended", () => {
        if (request !== generation) return;
        stop();
        $("status").textContent = "Microphone disconnected. Select an input and restart.";
      });
      listDevices();
      updateButtons();
    } catch (error) {
      if (request !== generation) return;
      stop(false);
      $("status").textContent =
        error.name === "NotAllowedError"
          ? "Microphone permission denied. Allow access in browser settings and retry."
          : error.name === "NotFoundError"
            ? "No microphone found."
            : "Could not start audio input. Check the device and try again.";
    }
  }

  function startDemo() {
    if (state === "demo") {
      stop();
      return;
    }
    stop(false);
    state = "demo";
    sampleRate = 48000;
    demoOffset = 0;
    resetSpectrum();
    $("status").textContent = "Silent demo · synthetic input";
    $("processing").textContent = "48 kHz · No microphone or sound output";
    updateButtons();
  }

  function measure(time) {
    if (state === "demo") {
      for (let i = 0; i < n; i++) {
        const t = (demoOffset + i) / sampleRate;
        samples[i] =
          0.18 * Math.sin(2 * Math.PI * 1000 * t) +
          0.065 * Math.sin(2 * Math.PI * 250 * t) +
          0.027 * Math.sin(2 * Math.PI * 4000 * t) +
          (Math.random() - 0.5) * 0.025;
      }
      demoOffset += Math.round(sampleRate / 15);
    } else if (analyser) analyser.getFloatTimeDomainData(samples);
    else return;
    const powers = fft(samples);
    const tau = Number($("average").value);
    const alpha = tau > 0 ? Math.exp(-Math.max(0.001, (time - lastFrame) / 1000) / tau) : 0;
    if (!averaged) averaged = new Float64Array(powers);
    else for (let i = 0; i < powers.length; i++) averaged[i] = alpha * averaged[i] + (1 - alpha) * powers[i];
    const spacing = sampleRate / n;
    const useBands = bands !== null;
    if (useBands) trace = bands.map((b) => ({ ...b, value: db(bandPower(b, averaged, spacing)) }));
    else {
      const first = Math.max(1, Math.ceil(MIN_HZ / spacing));
      const last = Math.min(averaged.length - 1, Math.floor(maxHz() / spacing));
      trace = [];
      for (let i = first; i <= last; i++) trace.push({ hz: i * spacing, value: db(averaged[i]) });
    }
    if (pressed("peak")) {
      if (peaks.length !== trace.length) peaks = trace.map((p) => p.value);
      else
        trace.forEach((p, i) => {
          peaks[i] = Math.max(peaks[i], p.value);
        });
    }
    let sum = 0;
    let peak = 0;
    for (const value of samples) {
      sum += value * value;
      peak = Math.max(peak, Math.abs(value));
    }
    const rms = db(sum / samples.length);
    const frequency = rms > -85 ? dominant(averaged, spacing, maxHz()) : null;
    $("dominant").textContent = frequency === null ? "— Hz" : hzText(frequency);
    $("rms").textContent = levelText(rms);
    $("level").textContent = levelText(db(peak * peak));
    if (peak >= 0.999) lastClip = time;
    $("clip").hidden = !lastClip || time - lastClip > 1500;
    hasData = true;
    $("empty").hidden = true;
    $("export").disabled = false;
  }

  function draw() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = rect.width;
    const h = rect.height;
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const left = w < 500 ? 40 : 54;
    const right = w - 12;
    const top = 16;
    const bottom = h - 30;
    const floor = Number($("floor").value);
    const x = (hz) => left + ((right - left) * Math.log(hz / MIN_HZ)) / Math.log(maxHz() / MIN_HZ);
    const y = (value) => top + ((bottom - top) * clamp(-value, 0, -floor)) / -floor;
    ctx.font = "11px system-ui, sans-serif";
    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let value = 0; value >= floor; value -= 10) {
      const py = y(value);
      ctx.strokeStyle = "#263744";
      ctx.beginPath();
      ctx.moveTo(left, py);
      ctx.lineTo(right, py);
      ctx.stroke();
      ctx.fillStyle = "#9cb0be";
      ctx.fillText(String(value), left - 6, py);
    }
    let lastLabel = -100;
    for (const hz of [
      20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 3000, 4000, 5000, 6000, 8000, 10000, 15000, 20000,
    ]) {
      if (hz > maxHz()) continue;
      const px = x(hz);
      const major = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].includes(hz);
      ctx.strokeStyle = major ? "#344754" : "#1c2a34";
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, bottom);
      ctx.stroke();
      if (major && px - lastLabel > (w < 500 ? 34 : 42)) {
        ctx.textAlign = hz === 20000 ? "right" : hz === 20 ? "left" : "center";
        ctx.fillStyle = "#b2c2ce";
        ctx.fillText(hz >= 1000 ? hz / 1000 + "k" : String(hz), px, bottom + 15);
        lastLabel = px;
      }
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, bottom - top);
    ctx.clip();
    const drawLine = (values, color) => {
      ctx.beginPath();
      trace.forEach((p, i) => {
        const px = x(p.hz);
        const py = y(values ? values[i] : p.value);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    };
    if (trace.length) {
      if (bands) {
        for (const p of trace) {
          const l = x(p.low);
          const r = x(p.high);
          const py = y(p.value);
          ctx.fillStyle = "#248b79";
          ctx.fillRect(l + 0.75, py, Math.max(1, r - l - 1.5), bottom - py);
          ctx.fillStyle = "#58e5c7";
          ctx.fillRect(l + 0.75, py, Math.max(1, r - l - 1.5), 1.5);
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(x(trace[0].hz), bottom);
        trace.forEach((p) => ctx.lineTo(x(p.hz), y(p.value)));
        ctx.lineTo(x(trace[trace.length - 1].hz), bottom);
        ctx.closePath();
        const fill = ctx.createLinearGradient(0, top, 0, bottom);
        fill.addColorStop(0, "#40c6a84d");
        fill.addColorStop(1, "#40c6a805");
        ctx.fillStyle = fill;
        ctx.fill();
        drawLine(null, "#47e0bd");
      }
      if (pressed("peak") && peaks.length === trace.length) drawLine(peaks, "#ffcb78");
    }
    if (pointer !== null && trace.length) {
      const hz = MIN_HZ * (maxHz() / MIN_HZ) ** clamp((pointer - left) / (right - left), 0, 1);
      let nearest;
      if (bands) nearest = trace.find((p) => hz >= p.low && hz <= p.high) || trace[0];
      else nearest = trace[clamp(Math.round(hz / (sampleRate / n)) - Math.ceil(MIN_HZ / (sampleRate / n)), 0, trace.length - 1)];
      const px = x(nearest.hz);
      const py = y(nearest.value);
      ctx.strokeStyle = "#d3e4ee";
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#d3e4ee";
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      $("cursor").textContent = hzText(nearest.hz) + " / " + nearest.value.toFixed(1) + " dB";
    } else $("cursor").textContent = "—";
    ctx.restore();
  }

  function tick(time) {
    if ((state === "mic" || state === "demo") && !frozen && time - lastFrame >= 65) {
      measure(time);
      draw();
      lastFrame = time;
    }
    requestAnimationFrame(tick);
  }

  $("start").addEventListener("click", startMic);
  $("demo").addEventListener("click", startDemo);
  $("freeze").addEventListener("click", () => {
    setFrozen(!frozen);
    draw();
  });
  $("peak").addEventListener("click", () => {
    const on = !pressed("peak");
    setPressed("peak", on);
    peaks = on ? trace.map((p) => p.value) : [];
    $("peak-legend").hidden = !on;
    draw();
  });
  $("clear").addEventListener("click", () => {
    peaks = [];
    draw();
  });
  $("device").addEventListener("change", () => {
    if (state === "mic") {
      stop(false);
      startMic();
    }
  });
  for (const key of settings)
    $(key).addEventListener("change", () => {
      if (key !== "floor" && key !== "average") {
        resetSpectrum();
        if (state === "idle") {
          $("rms").textContent = $("level").textContent = "— dBFS";
          updateButtons();
        }
      }
      if (key === "average") averaged = null;
      draw();
    });
  canvas.addEventListener("pointermove", (event) => {
    pointer = event.clientX - canvas.getBoundingClientRect().left;
    if (frozen || state === "idle") draw();
  });
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
    draw();
  });
  canvas.addEventListener("pointerdown", (event) => {
    pointer = event.clientX - canvas.getBoundingClientRect().left;
    draw();
  });
  $("fullscreen").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.getElementById("rta").requestFullscreen();
    } catch {
      $("status").textContent = "Full screen is not supported in this browser.";
    }
  });
  if (!document.fullscreenEnabled) $("fullscreen").hidden = true;
  document.addEventListener("fullscreenchange", () => {
    $("fullscreen").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
    draw();
  });
  $("export").addEventListener("click", () => {
    if (!trace.length) return;
    const csv = ["frequency_hz,level_dbfs" + (pressed("peak") && peaks.length === trace.length ? ",peak_dbfs" : "")];
    trace.forEach((p, i) =>
      csv.push(p.hz.toFixed(3) + "," + p.value.toFixed(3) + (pressed("peak") && peaks.length === trace.length ? "," + peaks[i].toFixed(3) : ""))
    );
    const url = URL.createObjectURL(new Blob([csv.join("\n")], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "rta-" + new Date().toISOString().replace(/[:.]/g, "-") + ".csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  navigator.mediaDevices?.addEventListener("devicechange", listDevices);
  window.addEventListener("pagehide", () => stop());
  resetSpectrum();
  updateButtons();
  listDevices();
  draw();
  requestAnimationFrame(tick);
})();
