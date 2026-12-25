/**
 * What the creatures look like. One unit of these drawings is one CSS px at
 * scale 1. x = 0 is the middle, y = 0 the ground, and up is negative.
 */
interface Shape {
  width: number;
  height: number;
  hips?: [left: number, right: number]; // where its boots are, if it has any
  head: Pair; // left and right end of what shows of it when it peeks or leans
  // How far it reaches from between its eyes, in 24 directions, clockwise from
  // the right. Read off the paths, so change it with them.
  reach: number[];
  // For hanging, if it can: where the arms leave the body, and how far from the
  // middle the hands are.
  arms?: { from: [Pair, Pair]; grip: number };
  body: string;
  horn?: string;
  marks?: string;
  eyes: EyePair[];
  eyesStickOut?: boolean; // of the outline, so they need a white edge too
  mouth?: { y: number; d: string; tooth?: string }; // seen while it speaks
}

type Pair = [x: number, y: number];

export interface EyePair {
  x: number;
  y: number;
  loose?: boolean; // free of the body: shut, they need a lid in its color
  // The line of a shut eye: how far it sits outward and down, and how wide it
  // is as a share of the eye.
  shut: { out: number; down: number; wide?: number };
  pair: [Eye, Eye];
}

export interface Eye {
  x: number;
  y: number;
  r: number;
  rest: Pair; // where the pupil idles, as a share of how far it can go
  dot?: number; // size of the pupil, 1 is normal
  lid?: number; // share of the eye it covers
  tilt?: number; // of the lid
}

export const ARM = 7; // from the top of a head to the bar it hangs from
export const FACE_SCALE = 0.675; // beside its comment in a list

export const BOOT =
  "M-2.5-8 L-2.5-2.6 Q-2.5-1-1-1 L4.8-1 Q6.4-1 6.3-2.8 Q6-4.9 3.9-5 L2.4-5.1 L2.4-8 Z";
export const FIST =
  "M-3.4 1.6 Q-3.6-3.2 0-3.4 Q3.6-3.2 3.4 1.6 Q3 3.6 0 3.6 Q-3 3.6-3.4 1.6 Z";
export const PAW =
  "M-4.2 2.4 Q-4.4-3.6 0-3.8 Q4.4-3.6 4.2 2.4 Q4 4.4 2.6 4.4 Q1.4 4.4 1.2 3 " +
  "Q.9 4.8-.6 4.8 Q-1.8 4.8-1.8 3 Q-2 4.4-3 4.2 Q-4.1 3.9-4.2 2.4 Z";

export const COLORS = {
  tomato: "#fb4a32",
  cobalt: "#2f64ff",
  marigold: "#ffb81c",
  leaf: "#4fc13d",
  pink: "#ff4c9f",
  violet: "#9d55f2",
};

export type ShapeName =
  | "tall"
  | "puddle"
  | "hairy"
  | "neck"
  | "egg"
  | "stack"
  | "horn"
  | "loaf";
export type ColorName = keyof typeof COLORS;

export const SHAPES: Record<ShapeName, Shape> = {
  // Permanently alarmed: big round eyes, pinprick pupils.
  tall: {
    width: 25,
    height: 50,
    hips: [-4.2, 4.2],
    head: [-12, 12],
    // prettier-ignore
    reach: [11, 10, 10, 11, 16, 44, 42, 44, 15, 11, 10, 10,
      11, 10, 9, 8, 7, 7, 6, 7, 7, 8, 9, 10],
    arms: {
      from: [
        [-7.8, -27],
        [7.8, -27],
      ],
      grip: 9.5,
    },
    body:
      "M-7.6-37 A5.4 5.4 0 0 1-1.6-46.6 Q-.5-45.6 0-45.1 Q.5-45.6 1.6-46.6 A5.4 5.4 0 0 1 " +
      "7.6-37 L8.2-10.6 Q8.4-6.6 4.2-6.6 L-4.2-6.4 Q-8.4-6.4-8.1-10.6 Z",
    eyesStickOut: true,
    eyes: [
      {
        x: 0,
        y: -42.4,
        shut: { out: -0.4, down: 0.7, wide: 0.42 },
        pair: [
          { x: -5.3, y: 0.2, r: 5.9, rest: [0, 0], dot: 0.72 },
          { x: 5.4, y: -0.5, r: 5.6, rest: [0, 0], dot: 0.72 },
        ],
      },
    ],
    mouth: {
      y: -29.6,
      d: "M-2.2-29.6 A2.5 3.2 0 1 0 2.8-29.6 A2.5 3.2 0 1 0-2.2-29.6 Z",
    },
  },
  // Cross-eyed.
  puddle: {
    width: 56,
    height: 26,
    head: [-28, 28],
    // prettier-ignore
    reach: [11, 10, 27, 25, 18, 18, 18, 16, 19, 25, 33, 10,
      11, 10, 9, 8, 7, 7, 6, 7, 7, 8, 9, 10],
    body:
      "M-21.5-1.1 C-25.8-.9-27.4-3.2-26.4-5.8 C-25.4-8.4-21.8-7.4-19.6-9.2 " +
      "C-17-11.6-14-12.6-11.2-11 C-8.8-9.6-6.6-10.2-6.6-14.6 C-7-20.8-5-23.8-1.4-23.8 " +
      "C1-23.8 2.4-22.6 3.2-21.4 C4-22.6 5.4-23.8 7.8-23.8 C11.4-23.8 13.4-20.8 13-15.8 " +
      "C12.8-11 14.4-10.6 16.8-11.8 C19.4-13 22-11.8 22.6-9.4 C23-7.8 27.4-7.8 27-4.2 " +
      "C26.6-1 23-.8 20.4-1.2 C17.2-1.8 16.2-4.2 13-4 C9.8-3.8 8.8-1 5.2-1 C1.4-1 " +
      ".4-3.6-3.2-3.6 C-6.8-3.6-7.8-1-11.6-1 C-15.2-1-18-1.4-21.5-1.1 Z",
    eyesStickOut: true,
    eyes: [
      {
        x: 3.2,
        y: -19,
        shut: { out: -0.2, down: 2.6, wide: 0.5 },
        pair: [
          { x: -5, y: 0, r: 5.3, rest: [0.85, 0.35] },
          { x: 5, y: 0, r: 5.3, rest: [-0.85, 0.35] },
        ],
      },
    ],
    mouth: { y: -9, d: "M-1.4-9.4 Q3.4-6.8 8-9.8" },
  },
  hairy: {
    width: 49,
    height: 40,
    head: [-23.5, 23.5],
    // prettier-ignore
    reach: [18, 23, 22, 26, 23, 18, 20, 17, 22, 28, 21, 23,
      22, 21, 18, 20, 16, 12, 15, 18, 17, 14, 18, 21],
    arms: {
      from: [
        [-15, -21],
        [15, -21],
      ],
      grip: 10,
    },
    body:
      "M-3-33 Q-.6-38 6-39 Q3.8-36.8 3.6-34 Q7.6-36.6 13.4-35.6 Q10.8-34 9.8-31.6 Q20-31.4 " +
      "22.2-21.4 Q19.6-22.8 17-22.6 Q23-17.4 23.4-9.4 Q21-11.6 18-12.2 Q21.4-7.4 20.6-1.4 " +
      "Q17-4.6 12.8-5 Q13-2.8 11.4-1.2 Q8.6-4.2 5.2-4.8 Q3.6-1.8.4-1 Q-2-3.8-5-4.8 " +
      "Q-7-1.8-10.4-1.2 Q-11.6-3.2-12.6-5.2 Q-16-2-20.8-1.4 Q-21-7.4-17.6-12 " +
      "Q-20.6-11.4-23.4-8.8 Q-23.4-17.4-17-22.6 Q-19.6-22.8-22.4-20.8 Q-20.4-30.6-10.4-31.6 " +
      "Q-11-34-14-35.2 Q-7.6-37-3-33 Z",
    eyes: [
      {
        x: 0,
        y: -21.4,
        shut: { out: 0.8, down: 0 },
        pair: [
          { x: -5, y: 0, r: 5.2, rest: [0.1, 0] },
          { x: 5, y: 0, r: 5.2, rest: [-0.1, 0] },
        ],
      },
    ],
    mouth: {
      y: -11,
      d: "M-4.6-12.6 L4.6-12.6 Q4-7.6 0-7.6 Q-4-7.6-4.6-12.6 Z",
      tooth: "M-2.2-12.4 L-2-10.4 L.2-10.4 L.3-12.4 Z",
    },
  },
  // A long stalk. The eyes stand free on top of it like a snail's.
  neck: {
    width: 36,
    height: 50,
    hips: [-6.4, 5.2],
    head: [-10.5, 13.5],
    // prettier-ignore
    reach: [11, 10, 9, 8, 8, 44, 42, 44, 37, 8, 9, 10,
      11, 10, 9, 8, 7, 7, 6, 7, 7, 8, 9, 10],
    body:
      "M-5-22 C-4.4-27-2.6-30.5-2.8-34.6 C-2.9-37.6-.9-39 1.6-39 C4.2-39 6-37.4 5.7-34.4 " +
      "C5.3-30 3.2-27 3.2-22.6 C3.4-19.6 6.4-19 9.6-17.8 C14.2-16 16.8-13.8 16.4-10.8 " +
      "C16-7.8 12-6.6 7.6-6.6 L-8.4-6.4 C-13.4-6.4-17-8-16.8-11.2 " +
      "C-16.6-15.4-13-16.8-9.8-17.8 C-6.6-18.8-5.3-19.4-5-22 Z",
    eyesStickOut: true,
    eyes: [
      {
        x: 1.6,
        y: -42.4,
        loose: true,
        shut: { out: 0, down: 0.2, wide: 0.6 },
        pair: [
          { x: -5.5, y: 0.8, r: 5.7, rest: [0.1, 0.25] },
          { x: 5.5, y: -1, r: 5.7, rest: [-0.1, 0.25] },
        ],
      },
    ],
  },
  egg: {
    width: 39,
    height: 42,
    hips: [-6.4, 7],
    head: [-18.5, 18.5],
    // prettier-ignore
    reach: [16, 17, 19, 20, 29, 26, 25, 26, 29, 23, 23, 19,
      17, 15, 15, 14, 14, 15, 16, 16, 17, 16, 16, 16],
    arms: {
      from: [
        [-14.8, -22],
        [16.6, -24],
      ],
      grip: 10,
    },
    body:
      "M-9-6.6 C-15-6.6-18.4-10-18.2-15.4 C-18-22.6-10-41 4.5-41 C14-41 18.2-28.8 18.2-19.6 " +
      "C18.2-10 13-6.8 7-6.6 Z",
    eyes: [
      {
        x: 1.4,
        y: -25,
        shut: { out: 0.8, down: 0 },
        pair: [
          { x: -4.6, y: 0, r: 7.6, rest: [-0.05, 0.05] },
          { x: 8.6, y: 2.8, r: 4.4, rest: [0.3, 0.2] },
        ],
      },
    ],
    mouth: { y: -11, d: "M-3.6-12.4 Q.6-10 4.8-12.8" },
  },
  // The upper head minds its own business.
  stack: {
    width: 41,
    height: 44,
    hips: [-7.6, 7.6],
    head: [-13, 17],
    // prettier-ignore
    reach: [14, 14, 13, 25, 40, 36, 34, 36, 40, 30, 13, 14,
      14, 13, 12, 10, 9, 9, 8, 9, 9, 10, 12, 13],
    arms: {
      from: [
        [-17.8, -19],
        [17.8, -19],
      ],
      grip: 13,
    },
    body:
      "M-7.4-26.4 C-10.6-27.8-12.8-30.4-12.2-34 C-11.2-40.6-5-43 2-43 C9.6-43 16-39.6 " +
      "16.2-33.2 C16.2-30 14-27.8 11.4-26.2 C16.8-24.4 19.6-21 19.4-16.2 C19.2-9.6 13-6.6 " +
      "6-6.6 L-6-6.4 C-13-6.4-19.4-9.4-19.4-16.4 C-19.4-21.6-14.6-25.2-7.4-26.4 Z",
    eyes: [
      {
        x: 2,
        y: -34.4,
        shut: { out: 0.8, down: 0 },
        pair: [
          { x: -4.7, y: 0, r: 4.8, rest: [-0.15, 0.1] },
          { x: 4.7, y: 0, r: 4.8, rest: [1, -0.5] },
        ],
      },
      {
        x: -1,
        y: -16.8,
        shut: { out: 0.8, down: 0 },
        pair: [
          { x: -4.7, y: 0, r: 4.8, rest: [0.15, -0.5] },
          { x: 4.7, y: 0, r: 4.8, rest: [0.15, -0.5] },
        ],
      },
    ],
  },
  // Has seen it all, and was not impressed.
  horn: {
    width: 42,
    height: 43,
    hips: [-8.8, 8.8],
    head: [-19.5, 20],
    // prettier-ignore
    reach: [18, 20, 23, 29, 24, 21, 20, 21, 24, 29, 23, 20,
      18, 16, 14, 13, 13, 13, 20, 15, 13, 14, 15, 16],
    arms: {
      from: [
        [-14.6, -22],
        [14.6, -22],
      ],
      grip: 10,
    },
    body:
      "M-16-6.6 C-19.5-6.6-20.4-9-20-12 C-18.8-21.6-12-33 1-33 C13.5-33 19.4-21.6 20.2-11.6 " +
      "C20.4-8.6 19-6.6 15.8-6.6 Z",
    horn:
      "M-4-30 C-3.6-34.5-1.8-39 .4-41.4 Q1.4-42.6 2-41.2 C3.4-38 4.2-34 4.4-30.6 " +
      "C4.4-28.4-3.8-27.8-4-30 Z",
    eyes: [
      {
        x: 0,
        y: -20.4,
        shut: { out: 0.8, down: 0 },
        pair: [
          { x: -5, y: 0, r: 5.2, rest: [0.1, 0.3], lid: 0.46, tilt: 5 },
          { x: 5, y: 0, r: 5.2, rest: [-0.1, 0.3], lid: 0.46, tilt: -5 },
        ],
      },
    ],
    mouth: { y: -11, d: "M-3.4-11.4 L3.6-11.8" },
  },
  // Rose more on one side than on the other.
  loaf: {
    width: 48,
    height: 40,
    hips: [-8.6, 8],
    head: [-22.5, 23.5],
    // prettier-ignore
    reach: [23, 19, 21, 29, 24, 21, 20, 21, 24, 29, 18, 16,
      19, 20, 18, 15, 17, 18, 18, 17, 16, 17, 23, 25],
    arms: {
      from: [
        [-17.4, -20],
        [18.6, -19],
      ],
      grip: 11,
    },
    body:
      "M-14.4-6.4 C-17-6.4-17.8-8-17.6-10.4 L-17.2-18.4 C-20.4-19.2-22.4-21.8-21.6-25 " +
      "C-20.6-29.2-15.6-30.4-12.4-28.6 C-12.6-35.4-5.4-39.4 1-37.8 C5-36.8 7.4-34.6 " +
      "8.4-31.6 C13.6-35.2 21.4-32.6 22.6-26 C23.4-21.4 21-17.6 17-17 L16.6-10.2 C16.4-7.6 " +
      "15.4-6.6 13-6.6 Z",
    marks: "M-6.4-33.4 L-4-30.4 M.2-34.6 L2-31.4 M14.4-28.6 L15.6-25.6",
    eyes: [
      {
        x: -1.6,
        y: -20.4,
        shut: { out: 0.7, down: 0 },
        pair: [
          { x: -4.9, y: 0.3, r: 5.1, rest: [0.45, 0.1] },
          { x: 4.6, y: -0.5, r: 5.5, rest: [-0.35, 0.1] },
        ],
      },
    ],
    mouth: { y: -11, d: "M-4.4-11.6 Q-1-9 2.6-11.6" },
  },
};

/**
 * Crowd: no legs, it stands behind others. Peek: over an edge, up to its eyes.
 * Lean: the same, lying on its side, from behind the right edge of the window.
 */
export type Pose = "stand" | "hang" | "crowd" | "peek" | "lean";

/** How much of it there is to see, at scale 1. */
export function poseSize(
  shape: ShapeName,
  pose: Pose
): { width: number; height: number } {
  const { width, height, head } = SHAPES[shape];
  if (pose === "hang") return { width, height: height + ARM };
  if (pose === "peek") return { width, height: downToEyes(shape) };
  if (pose === "lean") {
    return { width: downToEyes(shape), height: head[1] - head[0] };
  }
  return { width, height };
}

/** From the top of its head to just under its eyes. */
export function downToEyes(shape: ShapeName): number {
  const { height, eyes } = SHAPES[shape];
  const [{ y, pair }] = eyes;
  return height + 4 + Math.max(...pair.map((eye) => y + eye.y + eye.r));
}

const shapeNames = Object.keys(SHAPES) as ShapeName[];
const colorNames = Object.keys(COLORS) as ColorName[];

/**
 * The one that speaks a comment. Everyone sees the same one, in the panel too:
 * the web app has a copy of this (src/app/_components/creatures/shapes.ts), so
 * the names above have to stay in the same order in both.
 */
export function creatureFor(commentId: string): {
  shape: ShapeName;
  color: ColorName;
} {
  const pick = hash(commentId) % (shapeNames.length * colorNames.length);
  return {
    shape: shapeNames[pick % shapeNames.length],
    color: colorNames[Math.floor(pick / shapeNames.length)],
  };
}

// FNV-1a, then a mix, so that IDs that differ in one character land far apart.
function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
