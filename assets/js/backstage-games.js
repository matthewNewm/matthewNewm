(() => {
  const byId = (id) => document.getElementById(id);
  const earChoices = Array.from(document.querySelectorAll("#ear-choices button"));
  const frequencies = earChoices.map((button) => Number(button.dataset.frequency));
  const reference = byId("ear-reference");
  const boosted = byId("ear-boosted");
  const playback = byId("ear-playback");
  const earFeedback = byId("ear-feedback");
  let target;
  let answered = false;
  let heardMystery = false;
  let earCorrect = 0;
  let earTotal = 0;
  let earContext;
  let earBuffer;
  let earSource;
  let earFilter;
  let request = 0;

  function stopEar() {
    request++;
    if (earSource) {
      earSource.stop();
      earSource.disconnect();
      earFilter.disconnect();
      earSource = undefined;
      earFilter = undefined;
    }
    reference.setAttribute("aria-pressed", "false");
    boosted.setAttribute("aria-pressed", "false");
    playback.textContent = "Audio is off.";
  }

  // Create a quiet, normalized pink-noise loop using a bank of low-pass noise states.
  function pinkNoise(audio) {
    const length = audio.sampleRate * 4;
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    let low = 0;
    let mid = 0;
    let high = 0;
    let seed = 1831;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      low = 0.997 * low + 0.065 * white;
      mid = 0.97 * mid + 0.16 * white;
      high = 0.7 * high + 0.36 * white;
      samples[i] = (low + mid + high + 0.18 * white) * Math.min(1, i / 128, (length - 1 - i) / 128);
    }
    const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    for (let i = 0; i < length; i++) samples[i] *= 0.65 / Math.max(peak, 0.001);
    return buffer;
  }

  async function listen(isMystery) {
    document.dispatchEvent(new Event("backstage:ear-start"));
    const attempt = ++request;
    try {
      if (!earContext) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error("Web Audio unavailable");
        earContext = new Audio();
        earBuffer = pinkNoise(earContext);
      }
      await earContext.resume();
      if (attempt !== request) return;
      if (!earSource) {
        earSource = earContext.createBufferSource();
        earSource.buffer = earBuffer;
        earSource.loop = true;
        earFilter = earContext.createBiquadFilter();
        earFilter.type = "peaking";
        earFilter.frequency.value = target;
        earFilter.Q.value = 1.4;
        earFilter.gain.value = isMystery ? 8 : 0;
        const volume = earContext.createGain();
        volume.gain.value = 0.18;
        earSource.connect(earFilter);
        earFilter.connect(volume);
        volume.connect(earContext.destination);
        earSource.start();
      } else {
        earFilter.gain.setTargetAtTime(isMystery ? 8 : 0, earContext.currentTime, 0.015);
      }
      reference.setAttribute("aria-pressed", String(!isMystery));
      boosted.setAttribute("aria-pressed", String(isMystery));
      playback.textContent = isMystery ? "Playing B · Mystery EQ" : "Playing A · Flat reference";
      if (isMystery) {
        heardMystery = true;
        if (!answered) earChoices.forEach((button) => (button.disabled = false));
      }
    } catch {
      if (attempt !== request) return;
      stopEar();
      playback.textContent = "Audio could not start in this browser.";
    }
  }

  function newEarRound() {
    stopEar();
    const available = frequencies.filter((frequency) => frequency !== target);
    target = available[Math.floor(Math.random() * available.length)];
    answered = false;
    heardMystery = false;
    earChoices.forEach((button) => {
      button.disabled = true;
      button.classList.remove("is-wrong", "is-correct");
    });
    earFeedback.textContent = "Listen to B and choose a frequency.";
  }

  reference.addEventListener("click", () => listen(false));
  boosted.addEventListener("click", () => listen(true));
  byId("ear-stop").addEventListener("click", stopEar);
  byId("ear-next").addEventListener("click", newEarRound);
  document.addEventListener("backstage:mix-start", stopEar);
  window.addEventListener("pagehide", stopEar);
  earChoices.forEach((button) => {
    button.addEventListener("click", () => {
      if (answered || !heardMystery) return;
      answered = true;
      earTotal++;
      const correct = Number(button.dataset.frequency) === target;
      if (correct) earCorrect++;
      const answer = earChoices.find((choice) => Number(choice.dataset.frequency) === target);
      earChoices.forEach((choice) => (choice.disabled = true));
      answer.classList.add("is-correct");
      if (!correct) button.classList.add("is-wrong");
      earFeedback.textContent = correct ? `Correct! ${answer.textContent} was boosted.` : `Not quite. The boost was at ${answer.textContent}.`;
      byId("ear-score").textContent = `${earCorrect} / ${earTotal} correct`;
    });
  });
  newEarRound();

  const scenarios = [
    {
      title: "The wireless mic has no audio",
      clue: "RF is stable and the receiver is paired, but its AF meter stays dark when the performer speaks. The transmitter shows MUTE.",
      stage: "source",
      explanation: "The signal is missing at the transmitter. Unmute it and check audio at the receiver before moving farther down the chain.",
    },
    {
      title: "The bass DI is missing from the console",
      clue: "The DI signal reaches the stagebox. The channel has no input meter activity, and its patch points to a different socket.",
      stage: "input",
      explanation: "Correct the input patch. Check preamp metering before troubleshooting faders or bus routing.",
    },
    {
      title: "The lead vocal disappeared during a song",
      clue: "The channel's pre-fader meter and PFL sound normal. LR routing is correct, but the vocal DCA has been pulled to minus infinity.",
      stage: "channel",
      explanation: "The source and input are good. The channel's effective level is being controlled by its DCA, so check the DCA before repatching.",
    },
    {
      title: "The playback channel is visible but silent in the house",
      clue: "The input and post-fader channel meters show signal. The channel is unmuted, but Main LR is not selected as a destination.",
      stage: "bus",
      explanation: "The channel audio is healthy. Assign it to the intended bus, or route it through its correct subgroup.",
    },
    {
      title: "The whole PA is silent",
      clue: "Main LR post-fader meters show signal and the output patch is correct. The system DSP is powered, but its input meters are dark.",
      stage: "output",
      explanation: "Start at the console-to-DSP connection. Signal is present before the output stage, so check the physical or digital output path.",
    },
    {
      title: "The artist cannot hear their guitar in their IEMs",
      clue: "The guitar sounds normal in FOH, and other channels reach the artist's monitor mix. The guitar send to that aux is at minus infinity.",
      stage: "bus",
      explanation: "Check the guitar's send to the monitor bus, not the FOH channel fader or the artist's receiver.",
    },
    {
      title: "A podium mic sounds thin and quiet",
      clue: "The mic sounds normal on another console channel. Its input meter is good, but a 500 Hz high-pass filter is engaged on this channel.",
      stage: "channel",
      explanation: "The issue lies in channel processing. Check the high-pass filter and EQ rather than increasing preamp gain.",
    },
  ];
  const flowChoices = Array.from(document.querySelectorAll("#flow-choices button"));
  let remaining = [];
  let scenario;
  let flowRound = 0;
  let flowCorrect = 0;
  let flowTotal = 0;
  let flowAnswered = false;

  function nextScenario() {
    if (!remaining.length) remaining = scenarios.filter((item) => item !== scenario);
    const index = Math.floor(Math.random() * remaining.length);
    scenario = remaining.splice(index, 1)[0];
    flowRound++;
    flowAnswered = false;
    byId("flow-number").textContent = `Scenario ${flowRound}`;
    byId("flow-scenario").textContent = scenario.title;
    byId("flow-clue").textContent = scenario.clue;
    byId("flow-feedback").textContent = "Select the stage you would investigate first.";
    flowChoices.forEach((button) => {
      button.disabled = false;
      button.classList.remove("is-wrong", "is-correct");
    });
  }

  flowChoices.forEach((button) => {
    button.addEventListener("click", () => {
      if (flowAnswered) return;
      flowAnswered = true;
      flowTotal++;
      const correct = button.dataset.stage === scenario.stage;
      if (correct) flowCorrect++;
      flowChoices.forEach((choice) => {
        choice.disabled = true;
        if (choice.dataset.stage === scenario.stage) choice.classList.add("is-correct");
      });
      if (!correct) button.classList.add("is-wrong");
      byId("flow-feedback").textContent = `${correct ? "Correct!" : "Not quite."} ${scenario.explanation}`;
      byId("flow-score").textContent = `${flowCorrect} / ${flowTotal} correct`;
    });
  });
  byId("flow-next").addEventListener("click", nextScenario);
  nextScenario();
})();
