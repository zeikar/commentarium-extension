/** What a bubble looks like: a voice, a shout, a text to read, or only "…". */
export type BubbleKind = "voice" | "shout" | "block" | "hush";

export type BubbleContent =
  // whole: however long it is. label: a small line under it.
  | { text: string; whole?: boolean; label?: string }
  | { list: { id: string; text: string; isPosted?: true }[] } // comments
  | { hush: true };

export interface Point {
  x: number;
  y: number;
}

/** Part of a DOMRect. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const LONG = 80; // characters. Up to here a comment is a voice, beyond it a text

interface Form {
  power: number; // of the superellipse: 2 is an ellipse, 9 nearly a box
  padding: [x: number, y: number]; // around the words, at least
  air: [x: number, y: number]; // between any line of them and the outline
}
const FORMS: Record<BubbleKind, Form> = {
  voice: { power: 2.8, padding: [11, 8], air: [7, 4] },
  shout: { power: 2.5, padding: [14, 11], air: [9, 5] },
  block: { power: 5.5, padding: [13, 11], air: [4, 2] },
  hush: { power: 2.4, padding: [8, 6], air: [3, 2] },
};

/** Splits a text around its shouted words, which are the odd parts. */
export function splitShouts(text: string): string[] {
  return text.split(/(?<!\S)([A-Z]{5,}[^\w\s]*)(?!\S)/);
}

export function kindOf(content: BubbleContent): BubbleKind {
  if ("list" in content) return "block";
  if ("hush" in content) return "hush";
  if (content.text.length > LONG) return "block";
  return splitShouts(content.text).length > 1 ? "shout" : "voice";
}

/** How big the bubble around these words is, so that no line gets close to it. */
export function sizeAround(
  words: Box,
  lines: Box[],
  kind: BubbleKind
): { width: number; height: number } {
  const { power, padding, air } = FORMS[kind];
  const middleX = (words.left + words.right) / 2;
  const middleY = (words.top + words.bottom) / 2;
  let a = words.right - middleX + padding[0];
  let b = words.bottom - middleY + padding[1];
  const tooClose = (line: Box) => {
    const x = Math.max(middleX - line.left, line.right - middleX) + air[0];
    const y = Math.max(middleY - line.top, line.bottom - middleY) + air[1];
    return (x / a) ** power + (y / b) ** power > 1;
  };
  for (let i = 0; i < 80 && lines.some(tooClose); i++) {
    a += 1;
    b += 0.6;
  }
  return { width: Math.ceil(a * 2), height: Math.ceil(b * 2) };
}

/** The outline as one closed path, with its tail in it. The tip may be anywhere. */
export function outline(
  width: number,
  height: number,
  tip: Point,
  kind: BubbleKind
): string {
  return kind === "shout"
    ? spiky(width, height, tip)
    : rounded(width, height, tip, kind);
}

function rounded(
  width: number,
  height: number,
  tip: Point,
  kind: BubbleKind
): string {
  const isBlock = kind === "block";
  // Big boxes keep the corners of small ones.
  const extra = isBlock ? clamp((Math.min(width, height) - 90) / 22, 0, 7) : 0;
  const points = evenly(
    superellipse(width, height, {
      power: FORMS[kind].power + extra,
      wobble: isBlock ? 0.004 : 0.012,
      seed: (width * 7 + height * 3) % 6.28,
    }),
    3
  );
  const count = points.length;
  const at = (i: number) => points[(i + count) % count];

  // The root of the tail faces its tip, pulled a little towards the middle.
  const root = nearest(points, {
    x: tip.x + (width / 2 - tip.x) * 0.12,
    y: tip.y + (height / 2 - tip.y) * 0.12,
  });
  const half = clamp(Math.round(count / 14), 2, 3);

  let d = `M${xy(at(root + half))}`;
  for (let i = root + half; i < root + count - half; i++) {
    const [p, q] = [at(i), at(i + 1)];
    d += `Q${xy(p)} ${xy({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })}`;
  }
  d += `L${xy(at(root - half))}`;
  return d + tail(at, root, half, tip, tip.x < width / 2 ? -1 : 1) + "Z";
}

/** From one side of the root to the tip and back to the other side. */
function tail(
  at: (i: number) => Point,
  root: number,
  half: number,
  tip: Point,
  bend: number
): string {
  const [from, middle, to] = [at(root - half), at(root), at(root + half)];
  const axis = direction(middle, tip);
  const length = Math.hypot(tip.x - middle.x, tip.y - middle.y);
  const hook = bend * length * 0.1;
  const towardsTip = (p: Point) =>
    xy({
      x:
        middle.x +
        axis.x * length * 0.5 +
        (p.x - middle.x) * 0.3 -
        axis.y * hook,
      y:
        middle.y +
        axis.y * length * 0.5 +
        (p.y - middle.y) * 0.3 +
        axis.x * hook,
    });
  // It leaves the outline along the outline, so there is no corner at the joint.
  const bite = Math.min(5.5, length * 0.35);
  const along = (p: Point, before: Point) => {
    const way = direction(before, p);
    return xy({ x: p.x + way.x * bite, y: p.y + way.y * bite });
  };
  return (
    `C${along(from, at(root - half - 1))} ${towardsTip(from)} ${xy(tip)}` +
    `C${towardsTip(to)} ${along(to, at(root + half + 1))} ${xy(to)}`
  );
}

function spiky(width: number, height: number, tip: Point): string {
  const depth = 7;
  const { power } = FORMS.shout;
  const inner = evenly(
    superellipse(width - depth * 2, height - depth * 2, { power }),
    2
  ).map((p) => ({ x: p.x + depth, y: p.y + depth }));
  const count = inner.length;

  const spikes = Math.round((count * 2) / 21);
  const lows: Point[] = [];
  const highs: Point[] = [];
  for (let i = 0; i < spikes; i++) {
    lows.push(inner[Math.round((i / spikes) * count)]);
    const top = Math.round(((i + 0.5) / spikes) * count) % count;
    const way = direction(
      inner[(top - 1 + count) % count],
      inner[(top + 1) % count]
    );
    const reach = depth * [1, 0.7, 0.88][i % 3];
    highs.push({
      x: inner[top].x + way.y * reach,
      y: inner[top].y - way.x * reach,
    });
  }
  highs[nearest(highs, tip)] = tip;
  return `M${lows.map((low, i) => `${xy(low)}L${xy(highs[i])}`).join("L")}Z`;
}

/** The points of a superellipse in a box, clockwise from its right end. */
function superellipse(
  width: number,
  height: number,
  {
    power,
    wobble = 0,
    seed = 0,
  }: { power: number; wobble?: number; seed?: number }
): Point[] {
  const bent = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / power);
  return Array.from({ length: 1440 }, (_, i) => {
    const t = (i / 1440) * Math.PI * 2;
    // Drawn by hand: never quite the same swell twice.
    const swell =
      Math.sin(3 * t + seed) * 0.6 + Math.sin(2 * t + seed * 1.7) * 0.4;
    const k = 1 - wobble + wobble * swell;
    return {
      x: (width / 2) * (1 + k * bent(Math.cos(t))),
      y: (height / 2) * (1 + k * bent(Math.sin(t))),
    };
  });
}

/** The same closed line with its points at equal distances, about a step apart. */
function evenly(line: Point[], step: number): Point[] {
  const reached = [0]; // the length of the line up to each point, and around
  line.forEach((p, i) => {
    const next = line[(i + 1) % line.length];
    reached.push(reached[i] + Math.hypot(next.x - p.x, next.y - p.y));
  });
  const length = reached[line.length];
  const count = Math.max(12, Math.round(length / step));
  let j = 0;
  return Array.from({ length: count }, (_, i) => {
    const wanted = (length * i) / count;
    while (reached[j + 1] < wanted) j++;
    const share = (wanted - reached[j]) / (reached[j + 1] - reached[j] || 1);
    const [p, next] = [line[j], line[(j + 1) % line.length]];
    return {
      x: p.x + (next.x - p.x) * share,
      y: p.y + (next.y - p.y) * share,
    };
  });
}

function nearest(points: Point[], { x, y }: Point): number {
  const distances = points.map((p) => Math.hypot(p.x - x, p.y - y));
  return distances.indexOf(Math.min(...distances));
}

function direction(from: Point, to: Point): Point {
  const [x, y] = [to.x - from.x, to.y - from.y];
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function xy({ x, y }: Point): string {
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}
