(() => {
  "use strict";
  const root = document.getElementById("kit-tool");
  if (!root) return;
  const slug = root.dataset.tool;
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const add = (parent, tag, text, cls) => {
    const node = el(tag, text, cls);
    parent.append(node);
    return node;
  };
  const panel = (title) => {
    const node = add(root, "section", null, "kit-panel");
    if (title) add(node, "h2", title);
    return node;
  };
  const fields = (p) => add(p, "div", null, "kit-fields");
  let seq = 0;
  function field(p, label, value, options = {}) {
    const wrap = add(p, "div", null, "kit-field");
    const lab = add(wrap, "label", label);
    const input = add(wrap, options.choices ? "select" : options.multiline ? "textarea" : "input");
    input.id = "kit-field-" + ++seq;
    lab.htmlFor = input.id;
    if (options.choices)
      options.choices.forEach((choice) =>
        input.add(new Option(Array.isArray(choice) ? choice[1] : choice, Array.isArray(choice) ? choice[0] : choice))
      );
    else if (!options.multiline) {
      input.type = options.type || "number";
      if (options.min != null) input.min = options.min;
      if (options.max != null) input.max = options.max;
      input.step = options.step || "any";
    } else input.rows = options.rows || 5;
    input.value = String(value);
    return input;
  }
  const act = (p) => add(p, "div", null, "kit-actions");
  function button(p, name, fn, primary = false) {
    const b = add(p, "button", name, primary ? "primary" : "");
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  const note = (p, text) => add(p, "p", text, "kit-note");
  const status = (p, text) => {
    const n = add(p, "p", text, "kit-status");
    n.setAttribute("role", "status");
    return n;
  };
  const results = (p) => add(p, "div", null, "kit-results");
  function result(p, label) {
    const cell = add(p, "div", null, "kit-result");
    add(cell, "small", label);
    return add(cell, "strong", "—");
  }
  const num = (i) => (i.value === "" ? NaN : Number(i.value));
  const fmt = (n, digits = 2) => (Number.isFinite(n) ? n.toFixed(digits) : "—");
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const db = (p) => 10 * Math.log10(Math.max(p, 1e-15));
  const gain = (d) => 10 ** (d / 20);
  const bind = (inputs, fn) => {
    inputs.forEach((i) => i.addEventListener("input", fn));
    fn();
  };
  const download = (name, content, type = "text/plain") => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = el("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const csv = (rows) => rows.map((r) => r.map((v) => '"' + String(v ?? "").replaceAll('"', '""') + '"').join(",")).join("\n");
  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem("mn-tool-" + key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem("mn-tool-" + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  function full(p) {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else p.requestFullscreen?.().catch(() => {});
  }
  const chart = (p) => {
    const c = add(p, "canvas", null, "kit-plot");
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", "Measurement graph");
    return c;
  };
  function plot(c, curves, opts = {}) {
    const rect = c.getBoundingClientRect(),
      w = rect.width || 700,
      h = rect.height || 300,
      dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    const l = 49,
      r = w - 14,
      t = 14,
      b = h - 28,
      x0 = opts.x0 ?? 20,
      x1 = opts.x1 ?? 20000,
      y0 = opts.y0 ?? -30,
      y1 = opts.y1 ?? 12;
    const x = (v) => l + (r - l) * (opts.linear ? (v - x0) / (x1 - x0) : Math.log(v / x0) / Math.log(x1 / x0));
    const y = (v) => b - ((b - t) * (v - y0)) / (y1 - y0);
    g.font = "11px system-ui";
    g.textBaseline = "middle";
    g.textAlign = "right";
    for (let i = 0; i <= 6; i++) {
      const v = y0 + (i * (y1 - y0)) / 6,
        py = y(v);
      g.strokeStyle = "#293945";
      g.beginPath();
      g.moveTo(l, py);
      g.lineTo(r, py);
      g.stroke();
      g.fillStyle = "#aebfce";
      g.fillText(fmt(v, Math.abs(y1 - y0) < 10 ? 1 : 0), l - 6, py);
    }
    const ticks = opts.linear
      ? Array.from({ length: 5 }, (_, i) => x0 + (i * (x1 - x0)) / 4)
      : [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    g.textAlign = "center";
    for (const v of ticks) {
      if (v < x0 || v > x1) continue;
      const px = x(v);
      g.strokeStyle = "#293945";
      g.beginPath();
      g.moveTo(px, t);
      g.lineTo(px, b);
      g.stroke();
      g.fillStyle = "#aebfce";
      g.fillText(opts.linear ? fmt(v, 0) : v >= 1000 ? v / 1000 + "k" : v, px, b + 14);
    }
    g.save();
    g.beginPath();
    g.rect(l, t, r - l, b - t);
    g.clip();
    curves.forEach((curve, i) => {
      g.strokeStyle = ["#4bd9bd", "#ffc978", "#9cb9ff", "#f8a2be"][i % 4];
      g.lineWidth = 2;
      g.beginPath();
      let pen = false;
      for (const [a, v] of curve) {
        if (!Number.isFinite(a) || !Number.isFinite(v) || a < x0 || a > x1) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(x(a), y(v));
        else g.moveTo(x(a), y(v));
        pen = true;
      }
      g.stroke();
    });
    g.restore();
  }
  const logPoints = (f, N = 480) =>
    Array.from({ length: N }, (_, i) => {
      const hz = 20 * 1000 ** (i / (N - 1));
      return [hz, f(hz)];
    });
  function refreshChart(c, fn) {
    new ResizeObserver(fn).observe(c);
  }
  let audio = null,
    activeNodes = [],
    capture = null,
    timer = null,
    captureGeneration = 0;
  async function audioContext() {
    if (!audio || audio.state === "closed") audio = new (window.AudioContext || window.webkitAudioContext)();
    await audio.resume();
    return audio;
  }
  function stopAudio() {
    captureGeneration++;
    clearInterval(timer);
    timer = null;
    capture?.getTracks().forEach((t) => t.stop());
    capture = null;
    for (const n of activeNodes) {
      try {
        n.stop?.();
        n.disconnect();
      } catch {}
    }
    activeNodes = [];
    if (audio) {
      audio.close().catch(() => {});
      audio = null;
    }
  }
  window.addEventListener("pagehide", stopAudio);
  function noiseBuffer(a, pink = false) {
    const b = a.createBuffer(1, a.sampleRate * 3, a.sampleRate),
      d = b.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (pink) {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = clamp((b0 + b1 + b2 + w * 0.1848) * 0.18, -1, 1);
      } else d[i] = w * 0.5;
    }
    return b;
  }
  async function playNoise(pink, level = -30, filterSetup = null) {
    stopAudio();
    const a = await audioContext(),
      s = a.createBufferSource(),
      g = a.createGain();
    s.buffer = noiseBuffer(a, pink);
    s.loop = true;
    g.gain.value = gain(clamp(level, -70, -15));
    let end = s;
    if (filterSetup) end = filterSetup(a, s);
    end.connect(g).connect(a.destination);
    s.start();
    activeNodes.push(s, g);
    return { a, s, g };
  }
  async function inputs(select) {
    try {
      const old = select.value,
        devs = await navigator.mediaDevices.enumerateDevices();
      select.replaceChildren(new Option("Default input", ""));
      devs
        .filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "default")
        .forEach((d, i) => select.add(new Option(d.label || "Input " + (i + 1), d.deviceId)));
      if ([...select.options].some((o) => o.value === old)) select.value = old;
    } catch {}
  }
  async function startCapture(select, channels, st, callback) {
    stopAudio();
    const token = captureGeneration;
    st.textContent = "Waiting for microphone permission…";
    try {
      const a = await audioContext();
      const device = select.value;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: channels === 2 ? { exact: 2 } : { ideal: 1 },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          ...(device ? { deviceId: { exact: device } } : {}),
        },
        video: false,
      });
      if (token !== captureGeneration) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      capture = stream;
      const track = stream.getAudioTracks()[0];
      const settings = track.getSettings();
      if (channels === 2 && settings.channelCount !== 2) {
        stopAudio();
        st.textContent = "Stereo input could not be verified. A two-channel interface is required.";
        return;
      }
      const source = a.createMediaStreamSource(stream),
        split = a.createChannelSplitter(channels),
        nodes = [];
      source.connect(split);
      for (let i = 0; i < channels; i++) {
        const an = a.createAnalyser();
        an.fftSize = 8192;
        an.smoothingTimeConstant = 0;
        split.connect(an, i);
        nodes.push(an);
      }
      activeNodes.push(source, split, ...nodes);
      const flags = ["echoCancellation", "noiseSuppression", "autoGainControl"];
      st.textContent =
        "Live · " +
        a.sampleRate +
        " Hz · " +
        (flags.some((k) => settings[k] === true)
          ? "Warning: processing enabled"
          : flags.every((k) => settings[k] === false)
            ? "input processing off"
            : "processing not fully verifiable");
      inputs(select);
      callback(a, nodes);
      track.addEventListener("ended", () => {
        if (token === captureGeneration) {
          stopAudio();
          st.textContent = "Input disconnected.";
        }
      });
    } catch (e) {
      if (token === captureGeneration) {
        stopAudio();
        st.textContent = "Could not start input: " + e.message;
      }
    }
  }
  // Radix-2 FFT for cross-spectral measurements.
  function fft(samples, inverse = false, imag = null) {
    const n = samples.length,
      re = Float64Array.from(samples),
      im = imag ? Float64Array.from(imag) : new Float64Array(n);
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let len = 2; len <= n; len *= 2) {
      const angle = ((inverse ? 2 : -2) * Math.PI) / len;
      for (let i = 0; i < n; i += len)
        for (let k = 0; k < len / 2; k++) {
          const c = Math.cos(k * angle),
            s = Math.sin(k * angle),
            j = i + k,
            m = j + len / 2,
            tr = c * re[m] - s * im[m],
            ti = s * re[m] + c * im[m];
          re[m] = re[j] - tr;
          im[m] = im[j] - ti;
          re[j] += tr;
          im[j] += ti;
        }
    }
    if (inverse)
      for (let i = 0; i < n; i++) {
        re[i] /= n;
        im[i] /= n;
      }
    return { re, im };
  }
  function rms(x) {
    return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
  }
  function captureUI(p, channels, fn) {
    const f = fields(p),
      dev = field(f, "Audio input", "", { choices: [["", "Default input"]] });
    inputs(dev);
    const st = status(p, "Input off");
    const a = act(p);
    button(a, "Start input", () => startCapture(dev, channels, st, fn), true);
    button(a, "Stop", () => {
      stopAudio();
      st.textContent = "Input off";
    });
    return { st, dev };
  }

  function generator() {
    const p = panel("Generator");
    const f = fields(p),
      mode = field(f, "Signal", "Sine", { choices: ["Sine", "White noise", "Pink noise", "Log sweep"] }),
      hz = field(f, "Frequency (Hz)", 1000, { min: 20, max: 20000 }),
      end = field(f, "Sweep end (Hz)", 20000, { min: 20, max: 20000 }),
      duration = field(f, "Sweep duration (s)", 10, { min: 1, max: 120 }),
      level = field(f, "Output level (dBFS peak)", -35, { min: -70, max: -15, step: 1 });
    const st = status(p, "Output off");
    const a = act(p);
    button(
      a,
      "Start",
      async () => {
        stopAudio();
        try {
          const ac = await audioContext(),
            g = ac.createGain();
          g.gain.value = gain(clamp(num(level) || -35, -70, -15));
          g.connect(ac.destination);
          let s;
          if (mode.value.includes("noise")) {
            s = ac.createBufferSource();
            s.buffer = noiseBuffer(ac, mode.value === "Pink noise");
            s.loop = true;
          } else {
            s = ac.createOscillator();
            s.frequency.value = clamp(num(hz) || 1000, 20, Math.min(20000, ac.sampleRate / 2));
            if (mode.value === "Log sweep")
              s.frequency.exponentialRampToValueAtTime(
                clamp(num(end) || 20000, 20, Math.min(20000, ac.sampleRate / 2)),
                ac.currentTime + clamp(num(duration) || 10, 1, 120)
              );
          }
          s.connect(g);
          s.start();
          activeNodes.push(s, g);
          if (mode.value === "Log sweep") {
            s.stop(ac.currentTime + clamp(num(duration) || 10, 1, 120));
            s.onended = () => {
              if (audio === ac) st.textContent = "Sweep finished";
            };
          }
          st.textContent = mode.value + " running";
        } catch (e) {
          st.textContent = e.message;
        }
      },
      true
    );
    button(a, "Stop", () => {
      stopAudio();
      st.textContent = "Output off";
    });
    note(
      p,
      "Start with playback volume low and confirm routing before connecting to a PA. Settings apply when Start is pressed. Output is capped at −15 dBFS."
    );
  }
  function spl() {
    const p = panel("Sound level");
    const f = fields(p),
      weight = field(f, "Weighting", "A", { choices: ["A", "C", "Z"] }),
      speed = field(f, "Time weighting", "0.125", {
        choices: [
          ["0.125", "Fast (125 ms)"],
          ["1", "Slow (1 s)"],
        ],
      }),
      ref = field(f, "Known reference SPL (dB)", 94, { min: 60, max: 125 }),
      offset = field(f, "Calibration offset (dB; blank = dBFS)", "");
    const r = results(p),
      value = result(r, "Weighted RMS"),
      raw = result(r, "Unweighted input"),
      peak = result(r, "Maximum since start");
    let measured = null,
      average = null,
      max = -Infinity;
    const a = act(p);
    button(a, "Calibrate to reference", () => {
      if (!capture || measured === null || measured < 1e-10) {
        cal.textContent = "Start input with a stable reference signal first.";
        return;
      }
      const v = num(ref) - db(measured);
      if (Number.isFinite(v)) {
        offset.value = v.toFixed(2);
        average = null;
        max = -Infinity;
        cal.textContent = "Offset applied for this session. Recalibrate after changing hardware or gain.";
      }
    });
    button(a, "Clear maximum", () => {
      max = -Infinity;
    });
    const cal = status(p, "Calibrate with a known acoustic reference before interpreting SPL.");
    captureUI(p, 1, (ac, nodes) => {
      const an = nodes[0],
        n = an.fftSize,
        x = new Float32Array(n),
        spec = new Float32Array(n / 2);
      average = null;
      max = -Infinity;
      timer = setInterval(() => {
        an.getFloatTimeDomainData(x);
        an.getFloatFrequencyData(spec);
        measured = rms(x) ** 2;
        let total = 0,
          weighted = 0;
        for (let i = 1; i < spec.length; i++) {
          const hz = (i * ac.sampleRate) / n,
            h2 = hz * hz,
            power = 10 ** (spec[i] / 10);
          let w = 1;
          if (weight.value === "A") {
            const a = (12194 ** 2 * h2 * h2) / ((h2 + 20.6 ** 2) * Math.sqrt((h2 + 107.7 ** 2) * (h2 + 737.9 ** 2)) * (h2 + 12194 ** 2));
            w = (a * 10 ** (2 / 20)) ** 2;
          }
          if (weight.value === "C") {
            const c = (12194 ** 2 * h2) / ((h2 + 20.6 ** 2) * (h2 + 12194 ** 2));
            w = (c * 10 ** (0.06 / 20)) ** 2;
          }
          total += power;
          weighted += power * w;
        }
        const power = total ? (measured * weighted) / total : 0;
        const alpha = Math.exp(-0.1 / num(speed));
        average = average === null ? power : alpha * average + (1 - alpha) * power;
        const calibrated = Number.isFinite(num(offset));
        const reading = db(average) + (calibrated ? num(offset) : 0);
        const unit = calibrated ? " dB" + weight.value : " dBFS (" + weight.value + ")";
        max = Math.max(max, reading);
        value.textContent = fmt(reading, 1) + unit;
        raw.textContent = fmt(db(measured), 1) + " dBFS";
        peak.textContent = fmt(max, 1) + unit;
      }, 100);
    });
    [weight, speed, offset].forEach((i) =>
      i.addEventListener("input", () => {
        average = null;
        max = -Infinity;
      })
    );
    note(
      p,
      "Estimated, not a certified sound level meter. Calibration uses the unweighted RMS of a known reference; built-in microphone response, input processing and gain can invalidate measurements. Do not use for regulatory or hearing-safety compliance."
    );
  }
  function stereo(polarity = false) {
    const p = panel(polarity ? "Relative polarity" : "Two-channel measurement");
    note(
      p,
      "Connect a reference signal to input 1 and the measurement signal to input 2 on the same stereo interface. The tool does not feed inputs to speakers."
    );
    const r = results(p),
      delay = result(r, "Estimated delay (2 vs 1)"),
      corr = result(r, "Correlation at delay"),
      reading = result(r, polarity ? "Relative polarity" : "Mean coherence");
    const c = polarity ? null : chart(p),
      phase = polarity ? null : chart(p);
    if (!polarity)
      note(
        p,
        "Upper plot: magnitude (dB, green). Lower: phase (degrees, green). Coherence is reported for bins with reference energy. Delay is estimated within ±40 ms, not compensated."
      );
    let lastCurves = null;
    captureUI(p, 2, (ac, nodes) => {
      const n = nodes[0].fftSize,
        x = new Float32Array(n),
        y = new Float32Array(n),
        xx = new Float64Array(n),
        yy = new Float64Array(n),
        cr = new Float64Array(n),
        ci = new Float64Array(n);
      let frames = 0;
      timer = setInterval(() => {
        nodes[0].getFloatTimeDomainData(x);
        nodes[1].getFloatTimeDomainData(y);
        if (rms(x) < 0.0001 || rms(y) < 0.0001) {
          reading.textContent = "Insufficient signal";
          return;
        }
        const a = fft(x.map((v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))))),
          b = fft(y.map((v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)))));
        const retain = frames++ ? 0.8 : 0;
        for (let i = 0; i < n; i++) {
          const ar = a.re[i],
            ai = a.im[i],
            br = b.re[i],
            bi = b.im[i];
          xx[i] = retain * xx[i] + (1 - retain) * (ar * ar + ai * ai);
          yy[i] = retain * yy[i] + (1 - retain) * (br * br + bi * bi);
          cr[i] = retain * cr[i] + (1 - retain) * (ar * br + ai * bi);
          ci[i] = retain * ci[i] + (1 - retain) * (ar * bi - ai * br);
        }
        const time = fft(cr, true, ci).re;
        let best = 0,
          lag = 0;
        const maxLag = Math.min(n / 2 - 1, Math.floor(ac.sampleRate * 0.04));
        for (let i = -maxLag; i <= maxLag; i++) {
          const v = time[(i + n) % n];
          if (Math.abs(v) > Math.abs(best)) {
            best = v;
            lag = i;
          }
        }
        const norm = Math.sqrt(xx.reduce((s, v) => s + v, 0) * yy.reduce((s, v) => s + v, 0)) / n;
        const normalized = norm ? clamp(best / norm, -1, 1) : 0;
        delay.textContent = fmt((lag / ac.sampleRate) * 1000, 2) + " ms";
        corr.textContent = fmt(normalized, 2);
        if (polarity) {
          reading.textContent = Math.abs(normalized) < 0.4 ? "Inconclusive" : normalized > 0 ? "Same" : "Inverted";
          return;
        }
        const mag = [],
          ph = [];
        let cs = 0,
          count = 0;
        const maxRef = Math.max(...xx.subarray(1, n / 2));
        for (let i = 1; i < n / 2; i++) {
          const hz = (i * ac.sampleRate) / n;
          if (hz < 20 || hz > 20000 || xx[i] < maxRef * 1e-6 || yy[i] < 1e-9) continue;
          const coherence = clamp((cr[i] ** 2 + ci[i] ** 2) / (xx[i] * yy[i]), 0, 1);
          cs += coherence;
          count++;
          mag.push([hz, db((cr[i] ** 2 + ci[i] ** 2) / xx[i] ** 2)]);
          ph.push([hz, (Math.atan2(ci[i], cr[i]) * 180) / Math.PI]);
        }
        reading.textContent = frames < 4 ? "Averaging…" : fmt((cs / Math.max(1, count)) * 100, 0) + "%";
        lastCurves = [mag, ph];
        plot(c, [mag], { y0: -48, y1: 18 });
        plot(phase, [ph], { y0: -180, y1: 180 });
      }, 350);
    });
    if (c) {
      refreshChart(c, () => plot(c, [lastCurves?.[0] || []], { y0: -48, y1: 18 }));
      refreshChart(phase, () => plot(phase, [lastCurves?.[1] || []], { y0: -180, y1: 180 }));
    }
    note(
      p,
      polarity
        ? "Relative electrical polarity only. Use a known common signal. Acoustic reflections, unrelated content and dissimilar filters can make results inconclusive."
        : "Experimental cross-spectral estimator, not validated for precision PA alignment. Use broadband reference, stable gain, verified stereo input and compare against calibrated measurement software."
    );
  }
  function rf() {
    const p = panel("Frequency coordination");
    const f = fields(p),
      freq = field(f, "Frequencies in MHz (one per line)", "500.000\n500.500\n501.000", { multiline: true }),
      space = field(f, "Minimum channel spacing (kHz)", 350, { min: 0 }),
      guard = field(f, "IM margin (kHz)", 250, { min: 0 });
    const st = status(p, "");
    const wrap = add(p, "div", null, "kit-table-wrap");
    const table = add(wrap, "table", null, "kit-table");
    const calculate = () => {
      const strings = freq.value.split(/[\s,;]+/).filter(Boolean);
      const v = strings.map(Number);
      table.replaceChildren();
      if (v.length > 64 || v.some((x) => !Number.isFinite(x) || x <= 0)) {
        st.textContent = "Enter up to 64 positive frequencies.";
        return;
      }
      const issues = [];
      const addIssue = (target, product, desc) => {
        if (issues.length < 1000) issues.push([target.toFixed(3), product.toFixed(3), fmt(Math.abs(target - product) * 1000, 1), desc]);
      };
      for (let i = 0; i < v.length; i++)
        for (let j = i + 1; j < v.length; j++) {
          if (Math.abs(v[i] - v[j]) * 1000 < num(space)) addIssue(v[i], v[j], "Channel spacing");
        }
      const check = (p, desc, used) => {
        for (let i = 0; i < v.length; i++) if (!used.includes(i) && Math.abs(v[i] - p) * 1000 < num(guard)) addIssue(v[i], p, desc);
      };
      for (let i = 0; i < v.length; i++)
        for (let j = 0; j < v.length; j++)
          if (i !== j) {
            check(2 * v[i] - v[j], "2 × " + v[i] + " − " + v[j], [i, j]);
            for (let k = i + 1; k < v.length; k++) if (k !== j) check(v[i] + v[k] - v[j], v[i] + " + " + v[k] + " − " + v[j], [i, j, k]);
          }
      st.textContent = issues.length
        ? issues.length + (issues.length === 1000 ? "+" : "") + " potential conflicts"
        : "No conflicts under selected margins";
      const h = add(table, "tr");
      ["Target (MHz)", "Product (MHz)", "Separation (kHz)", "Cause"].forEach((x) => add(h, "th", x));
      issues.forEach((row) => {
        const tr = add(table, "tr");
        row.forEach((v) => add(tr, "td", v));
      });
    };
    button(act(p), "Check frequencies", calculate, true);
    calculate();
    note(
      p,
      "Third-order products only: 2f₁−f₂ and f₁+f₂−f₃. This is not an RF scan, legal-frequency checker, or manufacturer-specific coordination engine; confirm with Wireless Workbench and local regulations."
    );
  }
  function comb() {
    const p = panel("Two-source sum");
    const f = fields(p),
      ms = field(f, "Delay difference (ms)", 2, { min: 0, max: 100 }),
      rel = field(f, "Second source gain (dB)", 0, { min: -60, max: 12 }),
      invert = field(f, "Polarity", "Normal", { choices: ["Normal", "Inverted"] });
    const r = results(p),
      notch = result(r, "First cancellation"),
      distance = result(r, "Path difference"),
      c = chart(p);
    const draw = () => {
      const d = clamp(num(ms), 0, 100) / 1000,
        a = gain(num(rel)),
        inv = invert.value === "Inverted" ? -1 : 1;
      notch.textContent = d ? fmt((inv === 1 ? 0.5 : 1) / d, 1) + " Hz" : inv < 0 ? "DC / all if equal" : "None";
      distance.textContent = fmt(d * 343, 2) + " m";
      plot(c, [logPoints((h) => db(1 + a * a + 2 * a * inv * Math.cos(2 * Math.PI * h * d)))], { y0: -36, y1: 18 });
    };
    bind([ms, rel, invert], draw);
    refreshChart(c, draw);
    note(
      p,
      "Ideal coherent sources, free of reflections. Inverted polarity also creates a DC null when gains match. Unequal levels reduce cancellation depth."
    );
  }
  function gainStructure() {
    const p = panel("Signal chain");
    const f = fields(p),
      input = field(f, "Source peak (dBFS)", -30),
      pre = field(f, "Input gain (dB)", 20),
      channel = field(f, "Channel gain (dB)", -5),
      bus = field(f, "Bus gain (dB)", 0),
      out = field(f, "Output gain (dB)", -3);
    const r = results(p),
      preOut = result(r, "After input gain"),
      ch = result(r, "After channel"),
      bo = result(r, "After bus"),
      output = result(r, "Output peak"),
      head = result(r, "Minimum headroom");
    bind([input, pre, channel, bus, out], () => {
      const vals = [num(input) + num(pre)];
      vals.push(vals[0] + num(channel), vals[0] + num(channel) + num(bus), vals[0] + num(channel) + num(bus) + num(out));
      [preOut, ch, bo, output].forEach((x, i) => (x.textContent = fmt(vals[i], 1) + " dBFS"));
      const highest = Math.max(num(input), ...vals);
      head.textContent = highest > 0 ? "Over by " + fmt(highest, 1) + " dB" : fmt(-highest, 1) + " dB";
    });
    note(p, "An ideal digital gain chain. Actual preamp clipping, analog alignment, processing, summing and console internal headroom differ.");
  }
  function coverage() {
    const p = panel("Coverage geometry");
    const f = fields(p),
      dist = field(f, "Distance to audience (m)", 12, { min: 0.1 }),
      h = field(f, "Horizontal angle (°)", 90, { min: 1, max: 179 }),
      v = field(f, "Vertical angle (°)", 60, { min: 1, max: 179 }),
      sep = field(f, "Speaker separation (m)", 8, { min: 0 });
    const r = results(p),
      width = result(r, "Horizontal width"),
      height = result(r, "Vertical height"),
      overlap = result(r, "Horizontal overlap / gap");
    const c = chart(p);
    const draw = () => {
      const d = num(dist),
        w = 2 * d * Math.tan((clamp(num(h), 1, 179) * Math.PI) / 360),
        z = 2 * d * Math.tan((clamp(num(v), 1, 179) * Math.PI) / 360),
        s = num(sep),
        o = w - s;
      width.textContent = fmt(w) + " m";
      height.textContent = fmt(z) + " m";
      overlap.textContent = fmt(Math.abs(o)) + " m " + (o >= 0 ? "overlap" : "gap");
      const extent = Math.max(1, s / 2 + w / 2);
      plot(
        c,
        [
          [
            [-s / 2, 0],
            [-s / 2 - w / 2, d],
            [-s / 2 + w / 2, d],
            [-s / 2, 0],
          ],
          [
            [s / 2, 0],
            [s / 2 - w / 2, d],
            [s / 2 + w / 2, d],
            [s / 2, 0],
          ],
        ],
        { linear: true, x0: -extent, x1: extent, y0: 0, y1: Math.max(1, d) }
      );
    };
    bind([dist, h, v, sep], draw);
    refreshChart(c, draw);
    note(
      p,
      "Top-down straight-line model, identical parallel speakers. Nominal angle does not predict actual SPL, array behavior, tonal response or interference."
    );
  }
  function listTool(title, cols, defaults, key, compute = null) {
    const p = panel(title),
      wrap = add(p, "div", null, "kit-table-wrap"),
      table = add(wrap, "table", null, "kit-table"),
      thead = add(table, "thead"),
      tr = add(thead, "tr");
    cols.forEach((c) => add(tr, "th", c));
    if (compute) compute.headers.forEach((c) => add(tr, "th", c));
    add(tr, "th", "Actions");
    const body = add(table, "tbody");
    let rows = read(key, defaults);
    if (!Array.isArray(rows)) rows = defaults;
    const st = status(p, "Saved locally on this device when possible.");
    const persist = () => {
      st.textContent = save(key, rows) ? "Saved on this device" : "Local storage unavailable; export to keep changes.";
    };
    const display = () => {
      body.replaceChildren();
      rows.forEach((row, index) => {
        const r = add(body, "tr");
        cols.forEach((c, i) => {
          const td = add(r, "td"),
            inp = add(td, "input");
          inp.type = "text";
          inp.value = row[i] ?? "";
          inp.setAttribute("aria-label", c + " row " + (index + 1));
          inp.addEventListener("input", () => {
            rows[index][i] = inp.value;
            persist();
            updateComputed();
          });
        });
        if (compute) compute.headers.forEach(() => add(r, "td", "—", "kit-computed"));
        const td = add(r, "td");
        button(td, "↑", () => {
          if (index) {
            [rows[index - 1], rows[index]] = [rows[index], rows[index - 1]];
            persist();
            display();
          }
        });
        button(td, "×", () => {
          rows.splice(index, 1);
          persist();
          display();
        });
      });
      updateComputed();
    };
    const updateComputed = () => {
      if (!compute) return;
      const values = compute.calculate(rows);
      [...body.querySelectorAll("tr")].forEach((row, i) =>
        [...row.querySelectorAll(".kit-computed")].forEach((td, j) => (td.textContent = values[i]?.[j] ?? "—"))
      );
    };
    const a = act(p);
    button(
      a,
      "Add row",
      () => {
        rows.push(cols.map(() => ""));
        persist();
        display();
      },
      true
    );
    button(a, "Export CSV", () =>
      download(
        key + ".csv",
        csv([cols.concat(compute?.headers || []), ...rows.map((r, i) => r.concat(compute ? compute.calculate(rows)[i] : []))]),
        "text/csv"
      )
    );
    button(a, "Clear table", () => {
      if (confirm("Clear all rows on this device?")) {
        rows = [];
        persist();
        display();
      }
    });
    display();
    return p;
  }
  function patch() {
    const p = listTool(
      "Wireless inventory",
      ["Channel", "Performer", "Transmitter", "Receiver", "Frequency MHz", "Notes"],
      [
        ["1", "", "", "", "", ""],
        ["2", "", "", "", "", ""],
      ],
      "rf-patch"
    );
    note(p, "Use the frequency coordinator to test spacing and IM conflicts. Export this list for show paperwork.");
  }
  function micPlot() {
    const p = listTool(
      "Pack assignments by scene",
      ["Scene / cue", "Pack", "Performer / character", "Put on / remove / swap", "Location / notes"],
      [
        ["Act 1 / Scene 1", "1", "", "Put on", ""],
        ["Act 1 / Scene 2", "1", "", "Swap", ""],
      ],
      "mic-plot",
      {
        headers: ["Pack conflict"],
        calculate: (rows) =>
          rows.map((r, i) => [
            r[0] && r[1] && rows.some((s, j) => j !== i && s[0].trim() === r[0].trim() && s[1].trim() === r[1].trim() && s[2] !== r[2])
              ? "Check double assignment"
              : "—",
          ]),
      }
    );
    note(
      p,
      "One row per assignment or change. Duplicate pack/scene checks flag different performers at the same named cue; verify timing and handoffs manually."
    );
  }
  function countdown() {
    const p = panel("Show clock");
    const f = fields(p),
      minutes = field(f, "Minutes", 5, { min: 0, max: 1440 }),
      seconds = field(f, "Seconds", 0, { min: 0, max: 59 });
    const clock = add(p, "div", "05:00", "kit-clock"),
      cue = add(p, "div", "STANDBY", "kit-cue");
    let remaining = 300000,
      end = null;
    const render = () => {
      const s = Math.max(0, Math.ceil((end === null ? remaining : end - Date.now()) / 1000));
      clock.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
      if (end !== null && s === 0) {
        end = null;
        remaining = 0;
        cue.textContent = "GO";
        cue.dataset.state = "go";
      }
    };
    const setup = () => {
      remaining = Math.max(0, (num(minutes) * 60 + num(seconds)) * 1000);
      end = null;
      cue.textContent = "STANDBY";
      cue.dataset.state = "standby";
      render();
    };
    bind([minutes, seconds], setup);
    const a = act(p);
    button(
      a,
      "Start",
      () => {
        if (end === null) {
          if (remaining <= 0) setup();
          end = Date.now() + remaining;
          cue.textContent = "RUNNING";
          cue.dataset.state = "";
          render();
        }
      },
      true
    );
    button(a, "Pause", () => {
      if (end !== null) {
        remaining = Math.max(0, end - Date.now());
        end = null;
        cue.textContent = "PAUSED";
        render();
      }
    });
    button(a, "Reset", setup);
    button(a, "Go", () => {
      end = null;
      remaining = 0;
      cue.textContent = "GO";
      cue.dataset.state = "go";
      render();
    });
    button(a, "Full screen", () => full(p));
    setInterval(render, 150);
    note(p, "Deadline-based clock; opening other applications or device sleep can delay display updates.");
  }
  function rundown() {
    const p = panel("Event start");
    const f = fields(p),
      start = field(f, "Start time", read("show-start", "18:00"), { type: "time" });
    const toTime = (s) => {
      if (!Number.isFinite(s)) return "—";
      const min = Math.floor(s / 60),
        sec = Math.floor(s % 60);
      return (
        String(Math.floor(min / 60) % 24).padStart(2, "0") +
        ":" +
        String(min % 60).padStart(2, "0") +
        ":" +
        String(sec).padStart(2, "0") +
        (s >= 86400 ? " +" + Math.floor(s / 86400) + "d" : "")
      );
    };
    const calc = {
      headers: ["Start", "End"],
      calculate: (rows) => {
        const [h, m] = start.value.split(":").map(Number);
        let t = h * 3600 + m * 60;
        return rows.map((r) => {
          const from = t;
          const d = Number(r[1]);
          t += Number.isFinite(d) && d >= 0 ? Math.round(d * 60) : 0;
          return [toTime(from), toTime(t)];
        });
      },
    };
    listTool(
      "Run of show",
      ["Cue / segment", "Duration (min)", "Owner", "Notes"],
      [
        ["Doors", 15, "", ""],
        ["Welcome", 5, "", ""],
        ["First segment", 20, "", ""],
      ],
      "run-of-show",
      calc
    );
    start.addEventListener("input", () => {
      save("show-start", start.value);
      root.querySelector(".kit-table input")?.dispatchEvent(new Event("input"));
    });
  }
  function led() {
    const p = panel("LED wall dimensions");
    const f = fields(p),
      cols = field(f, "Panels across", 12, { min: 1, step: 1 }),
      rows = field(f, "Panels high", 7, { min: 1, step: 1 }),
      pw = field(f, "Panel width (mm)", 500, { min: 1 }),
      ph = field(f, "Panel height (mm)", 500, { min: 1 }),
      pitch = field(f, "Pixel pitch (mm)", 2.6, { min: 0.01 }),
      px = field(f, "Actual panel pixels wide (optional)", "", { min: 1, step: 1 }),
      py = field(f, "Actual panel pixels high (optional)", "", { min: 1, step: 1 });
    const r = results(p),
      panels = result(r, "Panel count"),
      size = result(r, "Physical dimensions"),
      res = result(r, "Pixel resolution"),
      aspect = result(r, "Aspect ratio"),
      total = result(r, "Total pixels");
    bind([cols, rows, pw, ph, pitch, px, py], () => {
      const c = Math.floor(num(cols)),
        v = Math.floor(num(rows)),
        x = num(px) || Math.round(num(pw) / num(pitch)),
        y = num(py) || Math.round(num(ph) / num(pitch));
      if ([c, v, x, y, num(pw), num(ph)].some((n) => !Number.isFinite(n) || n <= 0)) {
        [panels, size, res, aspect, total].forEach((e) => (e.textContent = "—"));
        return;
      }
      panels.textContent = c * v;
      size.textContent = fmt((c * num(pw)) / 1000) + " × " + fmt((v * num(ph)) / 1000) + " m";
      res.textContent = c * x + " × " + v * y;
      aspect.textContent = fmt((c * x) / (v * y), 3) + ":1";
      total.textContent = (c * v * x * y).toLocaleString();
    });
    note(
      p,
      "Enter the actual panel resolution when known; nominal pitch is rounded by manufacturers. Processor mapping and maximum load must be checked separately."
    );
  }
  function dmx() {
    const p = panel("Fixture addressing");
    const f = fields(p),
      start = field(f, "Start address", 1, { min: 1, max: 512, step: 1 }),
      uni = field(f, "Start universe", 1, { min: 1, step: 1 });
    const compute = {
      headers: ["Addresses"],
      calculate: (rows) => {
        let u = Math.max(1, Math.floor(num(uni) || 1)),
          a = clamp(Math.floor(num(start) || 1), 1, 512);
        return rows.map((row) => {
          const count = Number(row[1]),
            foot = Number(row[2]);
          if (!Number.isInteger(count) || count < 1 || count > 512 || !Number.isInteger(foot) || foot < 1 || foot > 512)
            return ["Invalid count / footprint"];
          let out = [];
          for (let i = 0; i < count; i++) {
            if (a + foot - 1 > 512) {
              u++;
              a = 1;
            }
            out.push(u + "." + String(a).padStart(3, "0"));
            a += foot;
            if (a > 512) {
              u++;
              a = 1;
            }
          }
          return [out.join(", ")];
        });
      },
    };
    listTool(
      "Fixture groups",
      ["Fixture", "Count", "Channels per fixture"],
      [
        ["Wash", 8, 16],
        ["Spot", 4, 24],
      ],
      "dmx",
      compute
    );
    bind([start, uni], () => root.querySelector(".kit-table input")?.dispatchEvent(new Event("input")));
    note(p, "Fixtures never cross a 512-address universe boundary. One group lists the start address of each fixture.");
  }
  function dante() {
    const p = panel("Bandwidth estimate");
    const f = fields(p),
      ch = field(f, "Audio channels", 64, { min: 1, step: 1 }),
      rate = field(f, "Sample rate (kHz)", 48, { choices: [48, 96, 192] }),
      bits = field(f, "Bit depth", 24, { choices: [16, 24, 32] }),
      receivers = field(f, "Unicast destinations", 1, { min: 1, step: 1 }),
      link = field(f, "Link speed (Mbps)", 1000, { choices: [100, 1000, 10000] });
    const r = results(p),
      payload = result(r, "PCM payload"),
      flow = result(r, "Estimated flows"),
      network = result(r, "Estimated traffic"),
      util = result(r, "Link utilization");
    bind([ch, rate, bits, receivers, link], () => {
      const channels = Math.max(1, Math.floor(num(ch))),
        dest = Math.max(1, Math.floor(num(receivers))),
        flows = Math.ceil(channels / 4) * dest,
        pcm = (channels * num(rate) * 1000 * num(bits) * dest) / 1e6,
        estimate = (flows * 6 * num(rate)) / 48;
      payload.textContent = fmt(pcm, 1) + " Mbps";
      flow.textContent = flows;
      network.textContent = fmt(estimate, 1) + " Mbps";
      util.textContent = fmt((100 * estimate) / num(link), 1) + "%";
    });
    note(
      p,
      "Rule of thumb: approximately 6 Mbps per four-channel flow at 48 kHz, scaled by rate. Device flow limits, channel packing, multicast, redundant networks and packet overhead vary. Check Dante Controller for actual device and link limits."
    );
  }
  function timecode() {
    const p = panel("SMPTE timecode");
    const f = fields(p),
      rate = field(f, "Frame rate", "29.97 DF", { choices: ["24", "25", "30", "23.976", "29.97", "29.97 DF", "50", "59.94", "59.94 DF", "60"] }),
      frames = field(f, "Frame count", 1800, { min: 0, step: 1 }),
      tc = field(f, "Timecode", "00:01:00;02", { type: "text" });
    const r = results(p),
      resultTc = result(r, "Timecode"),
      resultF = result(r, "Frame count"),
      elapsed = result(r, "Elapsed seconds");
    const config = () => {
      const s = rate.value,
        df = s.includes("DF"),
        nom = Math.round(parseFloat(s)),
        actual = s.startsWith("23.976") ? 24000 / 1001 : s.startsWith("29.97") ? 30000 / 1001 : s.startsWith("59.94") ? 60000 / 1001 : nom,
        drop = df ? Math.round(nom * 0.0666667) : 0;
      return { df, nom, actual, drop };
    };
    const toTC = () => {
      const { df, nom, actual, drop } = config(),
        n = Math.floor(num(frames));
      if (n < 0 || !Number.isFinite(n)) {
        resultTc.textContent = "Invalid frames";
        return;
      }
      let v = n;
      if (df) {
        const ten = nom * 600 - drop * 9,
          minute = nom * 60 - drop,
          d = Math.floor(n / ten),
          m = n % ten;
        v += drop * 9 * d + drop * Math.max(0, Math.floor((m - drop) / minute));
      }
      const hh = Math.floor(v / (nom * 3600)),
        mm = Math.floor(v / (nom * 60)) % 60,
        ss = Math.floor(v / nom) % 60,
        ff = v % nom;
      const t = [hh, mm, ss].map((x) => String(x).padStart(2, "0")).join(":") + (df ? ";" : ":") + String(ff).padStart(2, "0");
      resultTc.textContent = t;
      tc.value = t;
      elapsed.textContent = fmt(n / actual, 3);
      resultF.textContent = n.toLocaleString();
    };
    const fromTC = () => {
      const { df, nom, actual, drop } = config(),
        m = tc.value.match(/^(\d+):(\d{2}):(\d{2})[:;](\d{2})$/);
      if (!m) {
        resultF.textContent = "Invalid format";
        return;
      }
      const [h, min, s, f] = m.slice(1).map(Number);
      if (min >= 60 || s >= 60 || f >= nom || (df && min % 10 !== 0 && s === 0 && f < drop)) {
        resultF.textContent = "Invalid timecode";
        return;
      }
      const mins = h * 60 + min,
        n = (h * 3600 + min * 60 + s) * nom + f - drop * (mins - Math.floor(mins / 10));
      frames.value = n;
      resultF.textContent = n.toLocaleString();
      resultTc.textContent = tc.value;
      elapsed.textContent = fmt(n / actual, 3);
    };
    button(act(p), "Frames → timecode", toTC, true);
    button(act(p), "Timecode → frames", fromTC);
    rate.addEventListener("change", toTC);
    frames.addEventListener("input", toTC);
    toTC();
    note(p, "Frame counts are zero-based. Drop-frame skips timecode labels, not video frames. Hours are not wrapped at 24.");
  }
  function eq() {
    const p = panel("Three-band parametric EQ");
    const f = fields(p);
    const bands = [100, 1000, 5000].map((hz, i) => ({
      hz: field(f, "Band " + (i + 1) + " frequency (Hz)", hz, { min: 20, max: 20000 }),
      gain: field(f, "Band " + (i + 1) + " gain (dB)", 0, { min: -18, max: 18, step: 1 }),
      q: field(f, "Band " + (i + 1) + " Q", 1, { min: 0.1, max: 20, step: 0.1 }),
    }));
    const c = chart(p);
    let live = [],
      auditionGain = null;
    const curve = () => {
      plot(
        c,
        [
          logPoints((h) =>
            bands.reduce((sum, b) => {
              const f0 = clamp(num(b.hz), 20, 20000),
                A = 10 ** (clamp(num(b.gain), -18, 18) / 40),
                q = clamp(num(b.q), 0.1, 20),
                w = (2 * Math.PI * f0) / 48000,
                alpha = Math.sin(w) / (2 * q),
                omega = (2 * Math.PI * h) / 48000,
                cos = Math.cos(omega),
                sin = Math.sin(omega),
                c2 = Math.cos(2 * omega),
                s2 = Math.sin(2 * omega),
                b0 = 1 + alpha * A,
                b1 = -2 * Math.cos(w),
                b2 = 1 - alpha * A,
                a0 = 1 + alpha / A,
                a1 = b1,
                a2 = 1 - alpha / A;
              return (
                sum + db(((b0 + b1 * cos + b2 * c2) ** 2 + (b1 * sin + b2 * s2) ** 2) / ((a0 + a1 * cos + a2 * c2) ** 2 + (a1 * sin + a2 * s2) ** 2))
              );
            }, 0)
          ),
        ],
        { y0: -36, y1: 36 }
      );
      if (auditionGain) auditionGain.gain.value = gain(-42 - bands.reduce((sum, b) => sum + Math.max(0, clamp(num(b.gain) || 0, -18, 18)), 0));
      live.forEach((node, i) => {
        node.frequency.value = clamp(num(bands[i].hz), 20, 20000);
        node.gain.value = clamp(num(bands[i].gain), -18, 18);
        node.Q.value = clamp(num(bands[i].q), 0.1, 20);
      });
    };
    bind(
      bands.flatMap((b) => Object.values(b)),
      curve
    );
    refreshChart(c, curve);
    const st = status(p, "Audio off");
    const a = act(p);
    button(
      a,
      "Listen to pink noise",
      async () => {
        try {
          const playback = await playNoise(true, -42 - bands.reduce((sum, b) => sum + Math.max(0, clamp(num(b.gain) || 0, -18, 18)), 0), (ac, s) => {
            live = bands.map((b) => {
              const n = ac.createBiquadFilter();
              n.type = "peaking";
              n.frequency.value = clamp(num(b.hz), 20, 20000);
              n.gain.value = clamp(num(b.gain), -18, 18);
              n.Q.value = clamp(num(b.q), 0.1, 20);
              return n;
            });
            let last = s;
            live.forEach((n) => {
              last.connect(n);
              last = n;
            });
            activeNodes.push(...live);
            return last;
          });
          auditionGain = playback.g;
          curve();
          st.textContent = "Pink noise running";
        } catch (e) {
          st.textContent = e.message;
        }
      },
      true
    );
    button(a, "Stop", () => {
      stopAudio();
      live = [];
      auditionGain = null;
      st.textContent = "Audio off";
    });
    button(a, "Flat", () => {
      bands.forEach((b) => (b.gain.value = 0));
      curve();
    });
    note(p, "Cumulative biquad response at 48 kHz. Audio uses your device sample rate; begin at low listening volume.");
  }
  function compressor() {
    const p = panel("Dynamics");
    const f = fields(p),
      threshold = field(f, "Threshold (dBFS)", -24, { min: -60, max: 0 }),
      ratio = field(f, "Ratio", 4, { min: 1, max: 20, step: 0.1 }),
      knee = field(f, "Knee (dB)", 6, { min: 0, max: 40 }),
      attack = field(f, "Attack (ms)", 10, { min: 0, max: 1000 }),
      release = field(f, "Release (ms)", 150, { min: 0, max: 1000 }),
      makeup = field(f, "Makeup (dB)", 0, { min: -12, max: 18 }),
      input = field(f, "Example input (dBFS)", -10, { min: -60, max: 0 });
    const r = results(p),
      out = result(r, "Steady-state output"),
      gr = result(r, "Gain reduction");
    const c = chart(p);
    let live = null,
      level = null;
    const transfer = (x) => {
      const t = num(threshold),
        ra = Math.max(1, num(ratio)),
        k = Math.max(0, num(knee)),
        d = x - t;
      return k && Math.abs(d) < k / 2 ? x + ((1 / ra - 1) * (d + k / 2) ** 2) / (2 * k) : d > k / 2 ? t + d / ra : x;
    };
    const draw = () => {
      out.textContent = fmt(transfer(num(input)) + num(makeup), 1) + " dBFS";
      gr.textContent = fmt(num(input) - transfer(num(input)), 1) + " dB";
      const x = Array.from({ length: 121 }, (_, i) => -60 + i / 2);
      plot(c, [x.map((v) => [v, transfer(v) + num(makeup)]), x.map((v) => [v, v])], { linear: true, x0: -60, x1: 0, y0: -60, y1: 18 });
      if (live) {
        live.threshold.value = clamp(num(threshold), -100, 0);
        live.ratio.value = clamp(num(ratio), 1, 20);
        live.knee.value = clamp(num(knee), 0, 40);
        live.attack.value = clamp(num(attack) / 1000, 0, 1);
        live.release.value = clamp(num(release) / 1000, 0, 1);
        level.gain.value = gain(clamp(num(makeup), -12, 18));
      }
    };
    bind([threshold, ratio, knee, attack, release, makeup, input], draw);
    refreshChart(c, draw);
    const st = status(p, "Audio off");
    const a = act(p);
    button(
      a,
      "Listen to pulsing tone",
      async () => {
        stopAudio();
        try {
          const ac = await audioContext(),
            osc = ac.createOscillator(),
            mod = ac.createOscillator(),
            mg = ac.createGain(),
            amp = ac.createGain(),
            safe = ac.createGain();
          live = ac.createDynamicsCompressor();
          level = ac.createGain();
          osc.frequency.value = 440;
          mod.frequency.value = 1.5;
          mg.gain.value = 0.22;
          amp.gain.value = 0.25;
          mod.connect(mg).connect(amp.gain);
          osc.connect(amp).connect(live).connect(level).connect(safe).connect(ac.destination);
          safe.gain.value = 0.02;
          osc.start();
          mod.start();
          activeNodes.push(osc, mod, mg, amp, live, level, safe);
          draw();
          st.textContent = "Pulsing tone running";
        } catch (e) {
          st.textContent = e.message;
        }
      },
      true
    );
    button(a, "Stop", () => {
      stopAudio();
      live = level = null;
      st.textContent = "Audio off";
    });
    note(
      p,
      "Static transfer curve plus a live compressor audition; the audible signal is deliberately attenuated. Attack/release affect the time response, not the static graph."
    );
  }
  function theatre() {
    const p = panel("Mix the scene");
    const cast = ["Alex", "Blair", "Casey", "Drew", "Ensemble"],
      cues = [
        ["Alex", "I think we're early."],
        ["Blair", "No, look at the time!"],
        ["Alex", "Then we'd better go."],
        ["Casey", "Wait! I have the key."],
        ["Drew", "Everyone, this way."],
        ["Ensemble", "Together we can make it."],
        ["Casey", "Listen, I hear something."],
        ["Blair", "Let's get moving."],
      ];
    let at = 0,
      correct = 0,
      attempts = 0,
      open = new Set();
    const speaker = add(p, "h2", ""),
      line = add(p, "p", ""),
      score = status(p, "0 / 0 correct");
    const rack = add(p, "div", null, "kit-mix");
    const buttons = cast.map((name) => {
      const b = button(rack, name + " · OFF", () => {
        if (open.has(name)) open.delete(name);
        else open.add(name);
        b.textContent = name + (open.has(name) ? " · ON" : " · OFF");
        b.setAttribute("aria-pressed", open.has(name));
      });
      b.setAttribute("aria-pressed", "false");
      return b;
    });
    const update = () => {
      speaker.textContent = "Cue " + (at + 1) + " · " + cues[at][0];
      line.textContent = cues[at][1];
    };
    update();
    const a = act(p);
    button(
      a,
      "Take cue",
      () => {
        attempts++;
        const wanted = cues[at][0],
          ok = open.size === 1 && open.has(wanted);
        if (ok) correct++;
        score.textContent = (ok ? "Correct. " : "Expected only " + wanted + ". ") + correct + " / " + attempts + " correct";
        at = (at + 1) % cues.length;
        update();
      },
      true
    );
    button(a, "Reset", () => {
      at = correct = attempts = 0;
      open.clear();
      buttons.forEach((b, i) => {
        b.textContent = cast[i] + " · OFF";
        b.setAttribute("aria-pressed", "false");
      });
      score.textContent = "0 / 0 correct";
      update();
    });
    note(
      p,
      "Script-based practice, not a multitrack playback. Open only the current speaker's channel and close the previous one before taking the cue."
    );
  }
  function feedback() {
    const p = panel("Frequency identification");
    const choices = [125, 250, 500, 1000, 2000, 4000, 8000];
    let target = choices[Math.floor(Math.random() * choices.length)],
      score = 0,
      tries = 0,
      answered = false;
    const st = status(p, "Listen to the mystery frequency, then choose."),
      points = add(p, "p", "0 / 0 correct");
    const a = act(p);
    button(
      a,
      "Play tone",
      async () => {
        stopAudio();
        try {
          const ac = await audioContext(),
            o = ac.createOscillator(),
            g = ac.createGain();
          o.frequency.value = target;
          g.gain.value = 0.012;
          o.connect(g).connect(ac.destination);
          o.start();
          o.stop(ac.currentTime + 1.2);
          activeNodes.push(o, g);
        } catch (e) {
          st.textContent = e.message;
        }
      },
      true
    );
    button(a, "Stop", stopAudio);
    const answers = add(p, "div", null, "kit-answer");
    choices.forEach((hz) =>
      button(answers, hz + " Hz", () => {
        if (answered) return;
        answered = true;
        tries++;
        if (hz === target) score++;
        points.textContent = score + " / " + tries + " correct";
        st.textContent = (hz === target ? "Correct: " : "It was ") + target + " Hz.";
        stopAudio();
      })
    );
    button(a, "Next round", () => {
      stopAudio();
      let next = target;
      while (next === target) next = choices[Math.floor(Math.random() * choices.length)];
      target = next;
      answered = false;
      st.textContent = "New mystery frequency.";
    });
    note(p, "Short, quiet synthetic tones. Start with the device volume low; do not use this with an active PA.");
  }
  function rfQuiz() {
    const p = panel("Wireless fault scenarios");
    const questions = [
      [
        "One mic cuts out when its performer moves upstage. Audio is clean near the receiver.",
        "Antenna coverage / line of sight",
        "Mic capsule EQ",
        "Compressor release",
        "Check antenna placement, diversity and RF level along the movement path.",
      ],
      [
        "A receiver shows RF activity while its assigned transmitter is switched off.",
        "Interference on the tuned frequency",
        "Low channel fader",
        "Monitor mix routing",
        "Scan with transmitters off and inspect competing RF before assigning a clear channel.",
      ],
      [
        "Two wireless units work alone but a third channel becomes noisy when both are switched on.",
        "Intermodulation products",
        "Speaker polarity",
        "Missing phantom power",
        "Coordinate the full group of frequencies; check third-order products and RF overload.",
      ],
      [
        "RF meters remain strong, but the microphone sounds distorted at loud moments.",
        "Transmitter input sensitivity",
        "Antenna cable length",
        "Network switch speed",
        "Check capsule/transmitter input gain and downstream gain staging.",
      ],
      [
        "Many receivers lose signal when an active antenna distribution unit is unplugged.",
        "Shared antenna distribution",
        "Individual beltpack battery",
        "Incorrect EQ",
        "Inspect power, antenna distribution, and shared cabling before individual transmitters.",
      ],
      [
        "One bodypack suddenly loses RF and its battery indicator is flashing.",
        "Battery / battery contacts",
        "Digital audio patch",
        "Speaker delay",
        "Replace or reseat the battery and confirm the transmitter is stable.",
      ],
    ];
    let i = 0,
      correct = 0,
      tries = 0,
      answered = false;
    const title = add(p, "h2", ""),
      prompt = add(p, "p", ""),
      answers = add(p, "div", null, "kit-answer"),
      st = status(p, ""),
      score = add(p, "p", "");
    const render = () => {
      answered = false;
      title.textContent = "Scenario " + (i + 1);
      prompt.textContent = questions[i][0];
      answers.replaceChildren();
      const indexes = [1, 2, 3].sort(() => Math.random() - 0.5);
      indexes.forEach((j) =>
        button(answers, questions[i][j], () => {
          if (answered) return;
          answered = true;
          tries++;
          if (j === 1) correct++;
          st.textContent = (j === 1 ? "Correct. " : "Not quite. ") + questions[i][4];
          score.textContent = correct + " / " + tries + " correct";
        })
      );
      st.textContent = "Choose the most likely first check.";
      score.textContent = correct + " / " + tries + " correct";
    };
    button(
      act(p),
      "Next scenario",
      () => {
        i = (i + 1) % questions.length;
        render();
      },
      true
    );
    render();
  }
  function flow() {
    const p = panel("Signal path");
    const f = fields(p),
      name = field(f, "Stage name", "", { type: "text" }),
      type = field(f, "Type", "Source", { choices: ["Source", "Input", "Processing", "Bus", "Output", "Network", "Other"] });
    let nodes = read("signal-flow", [
      ["Vocal mic", "Source"],
      ["Stagebox", "Input"],
      ["Console", "Processing"],
      ["Main bus", "Bus"],
      ["PA", "Output"],
    ]);
    const diagram = add(p, "div", null, "kit-flow"),
      st = status(p, "");
    const render = () => {
      diagram.replaceChildren();
      nodes.forEach((n, i) => {
        if (i) add(diagram, "span", "→");
        const block = add(diagram, "div", null, "kit-node");
        add(block, "strong", n[0]);
        add(block, "small", n[1]);
        const a = act(block);
        button(a, "←", () => {
          if (i) {
            [nodes[i - 1], nodes[i]] = [nodes[i], nodes[i - 1]];
            render();
          }
        });
        button(a, "×", () => {
          nodes.splice(i, 1);
          render();
        });
      });
      st.textContent = save("signal-flow", nodes) ? "Saved locally" : "Export to save your path";
    };
    const a = act(p);
    button(
      a,
      "Add stage",
      () => {
        if (name.value.trim()) {
          nodes.push([name.value.trim(), type.value]);
          name.value = "";
          render();
        }
      },
      true
    );
    button(a, "Export diagram", () => {
      const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
      const w = Math.max(240, nodes.length * 200),
        svg =
          '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          w +
          '" height="140" viewBox="0 0 ' +
          w +
          ' 140"><rect width="100%" height="100%" fill="#101820"/>' +
          nodes
            .map(
              (n, i) =>
                '<rect x="' +
                (i * 200 + 10) +
                '" y="30" width="165" height="80" rx="8" fill="#183b3a" stroke="#4ad9bd"/><text x="' +
                (i * 200 + 92) +
                '" y="65" text-anchor="middle" fill="white" font-family="sans-serif" font-size="14">' +
                esc(n[0]) +
                '</text><text x="' +
                (i * 200 + 92) +
                '" y="86" text-anchor="middle" fill="#a6c9ce" font-family="sans-serif" font-size="11">' +
                esc(n[1]) +
                "</text>" +
                (i < nodes.length - 1 ? '<text x="' + (i * 200 + 178) + '" y="76" font-size="22" fill="#4ad9bd">→</text>' : "")
            )
            .join("") +
          "</svg>";
      download("signal-flow.svg", svg, "image/svg+xml");
    });
    button(a, "Clear", () => {
      if (confirm("Clear the signal path?")) {
        nodes = [];
        render();
      }
    });
    render();
    note(p, "Linear path builder. Use multiple named paths for routing branches; it does not simulate signal processing.");
  }
  const tools = {
    "signal-generator": generator,
    "spl-meter": spl,
    "transfer-function": () => stereo(false),
    "rf-coordinator": rf,
    "comb-filter": comb,
    "gain-structure": gainStructure,
    "speaker-coverage": coverage,
    "polarity-tester": () => stereo(true),
    "rf-patch": patch,
    "mic-plot": micPlot,
    countdown,
    "run-of-show": rundown,
    "led-wall": led,
    dmx,
    dante,
    timecode,
    "parametric-eq": eq,
    compressor,
    "theatre-mixing": theatre,
    "feedback-training": feedback,
    "rf-troubleshooting": rfQuiz,
    "signal-flow": flow,
  };
  if (tools[slug]) tools[slug]();
  else root.textContent = "Tool not found.";
})();
