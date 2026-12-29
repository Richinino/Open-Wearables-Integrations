// The one rare moment of the board: a crown leaves one name, flies in an arc and lands by
// another. Plain Web Animations on clones in an empty layer, so React never sees them.

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const FLIGHT_MS = 760;
const FRAMES = 28;

export interface Flight { done: Promise<void>; cancel: () => void }

/** `from` is where the crown was before it changed hands; `target` is its new place. */
export function flyCrown(layer: HTMLElement, from: DOMRect, target: HTMLElement): Flight {
  const box = layer.getBoundingClientRect();
  const icon = target.querySelector("svg");
  const to = (icon ?? target).getBoundingClientRect();
  if (!icon) return { done: Promise.resolve(), cancel: () => {} };
  const start = { x: from.left - box.left, y: from.top - box.top };
  const end = { x: to.left - box.left, y: to.top - box.top };
  const right = Math.max(start.x, end.x);
  const bend = { x: right + Math.max(0, Math.min(120, box.width - right - 40)), y: (start.y + end.y) / 2 - 14 };
  const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
  const path = Array.from({ length: FRAMES + 1 }, (_, index) => {
    const u = index / FRAMES;
    const t = ease(u);
    const at = (axis: "x" | "y") => (1 - t) ** 2 * start[axis] + 2 * (1 - t) * t * bend[axis] + t * t * end[axis];
    return { transform: `translate(${at("x").toFixed(1)}px, ${at("y").toFixed(1)}px) scale(${(1 + 0.6 * Math.sin(Math.PI * u)).toFixed(3)})` };
  });

  const flyer = icon.cloneNode(true) as SVGElement;
  Object.assign(flyer.style, { width: `${to.width}px`, height: `${to.height}px` });
  layer.append(flyer);
  target.style.opacity = "0";
  const flight = flyer.animate(path, { duration: FLIGHT_MS, fill: "forwards" });

  let over = false;
  const end_ = (landed: boolean) => {
    if (over) return;
    over = true;
    flyer.remove();
    target.style.opacity = "";
    if (!landed) return;
    target.animate([{ transform: "scale(1.25)" }, { transform: "scale(0.94)", offset: 0.5 }, { transform: "none" }], { duration: 320, easing: EASE_OUT });
    const ring = document.createElement("span");
    ring.className = "ring";
    Object.assign(ring.style, { left: `${end.x}px`, top: `${end.y}px`, width: `${to.width}px`, height: `${to.height}px` });
    layer.append(ring);
    ring.animate([{ transform: "scale(0.7)", opacity: 0.9 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 620, easing: EASE_OUT, fill: "both" }).finished.then(() => ring.remove(), () => ring.remove());
  };
  return {
    done: flight.finished.then(() => end_(true), () => end_(false)),
    cancel: () => { flight.cancel(); end_(false); },
  };
}

/** Whoever moves down fades at the crossing, so two names never sit on each other. */
export function giveWay(row: HTMLElement, slow: boolean): void {
  row.animate([{ opacity: getComputedStyle(row).opacity }, { opacity: 0.08, offset: slow ? 0.5 : 0.2 }, { opacity: 1 }], { duration: slow ? 620 : 420, easing: slow ? EASE_IN_OUT : "ease" });
}
