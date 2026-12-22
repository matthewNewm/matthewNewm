(() => {
  const wave = document.querySelector(".signal-wave-link .signal-wave");
  if (!wave || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const bars = Array.from(wave.querySelectorAll("i"));
  const graphic = wave.closest("a");

  let visible = true;
  const sync = () => wave.toggleAttribute("data-paused", !visible || document.hidden);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(wave);
  }
  document.addEventListener("visibilitychange", sync);
  let pending = 0;
  let latest;
  graphic.addEventListener("pointermove", (event) => {
    latest = event;
    if (!pending) pending = requestAnimationFrame(render);
  });
  function render() {
    pending = 0;
    const event = latest;
    const bounds = wave.getBoundingClientRect();
    const position = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const intensity = 1 - Math.min(1, Math.abs(event.clientY - bounds.top - bounds.height / 2) / (bounds.height / 2));
    wave.classList.add("signal-wave-active");
    bars.forEach((bar, index) => {
      const distance = Math.abs(index / (bars.length - 1) - position);
      const envelope = Math.exp(-distance * distance * 65);
      const ripple = 0.68 + 0.32 * Math.cos(distance * 45);
      bar.style.setProperty("--response", (0.15 + envelope * ripple * (0.6 + intensity * 0.65)).toFixed(3));
    });
  }
  const reset = () => {
    cancelAnimationFrame(pending);
    pending = 0;
    wave.classList.remove("signal-wave-active");
  };
  graphic.addEventListener("pointerleave", reset);
  graphic.addEventListener("pointercancel", reset);
})();
