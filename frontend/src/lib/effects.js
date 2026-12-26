// Small bits of feedback: the product photo flying into the cart, and the notification chime.

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// A copy of the product photo flies to the cart icon, then the icon bounces.
export function flyToCart(source) {
  const target = [...document.querySelectorAll("[data-cart-target]")].find((el) => el.offsetParent !== null);
  if (!source || !target) return;
  const bounce = () => target.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.35) rotate(-8deg)" }, { transform: "scale(0.92) rotate(5deg)" }, { transform: "scale(1)" }],
    { duration: 520, easing: "ease-out" });
  if (calm()) return bounce();

  const from = source.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const size = Math.min(from.width, from.height, 220);
  const startX = from.left + from.width / 2 - size / 2;
  const startY = from.top + from.height / 2 - size / 2;
  const dx = to.left + to.width / 2 - (startX + size / 2);
  const dy = to.top + to.height / 2 - (startY + size / 2);

  const flyer = source.cloneNode(true);
  Object.assign(flyer.style, {
    position: "fixed", left: `${startX}px`, top: `${startY}px`, width: `${size}px`, height: `${size}px`, margin: 0, padding: 0,
    objectFit: "contain", background: "#fff", borderRadius: "16px", boxShadow: "0 12px 30px rgba(40,116,240,.3)",
    zIndex: 70, pointerEvents: "none", transformOrigin: "center",
  });
  flyer.setAttribute("aria-hidden", "true");
  document.body.appendChild(flyer);
  // up a little first, then a curve down into the cart
  const anim = flyer.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1, offset: 0 },
    { transform: `translate(${dx * 0.25}px, ${dy * 0.25 - 50}px) scale(0.75)`, opacity: 1, offset: 0.35 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0.4, offset: 1 },
  ], { duration: 800, easing: "cubic-bezier(.5,0,.75,.4)" });
  anim.onfinish = () => { flyer.remove(); bounce(); };
  anim.oncancel = () => flyer.remove();
}

// A short two-note chime made in the browser (no sound file). Browsers only allow sound after the person
// has clicked or typed on the page once, so it stays quiet before that.
let audio;
export function chime() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") return;
    const now = audio.currentTime;
    [[880, 0], [1318.5, 0.14]].forEach(([freq, at]) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.09, now + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.7);
      osc.connect(gain).connect(audio.destination);
      osc.start(now + at); osc.stop(now + at + 0.75);
    });
  } catch { /* no audio available: fine */ }
}
// unlock sound on the first tap or key press
if (typeof window !== "undefined") {
  const unlock = () => {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch { /* ignore */ }
    window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock); window.addEventListener("keydown", unlock);
}
