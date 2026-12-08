// Tompel at his desk, drawn in code rather than from an image: shapes for the masses, shading
// from a light at the top left, an outline worked out from where the parts meet, and small
// stamps for the face. His look is Felterra: Tall Order's: a white coat, black ears and crown
// with a white blaze between them, a saddle low down his flanks, a black tail, the patch by his
// mouth he's named for, green eyes, and his red collar with white dots and a bell.
//
// Every pose is drawn from scratch by `draw`, which is fast enough to run once per new pose; the
// page keeps what it has drawn.

export const WIDTH = 96;
export const HEIGHT = 80;

type Color = readonly [number, number, number];
type Shades = readonly [Color, Color, Color];

/** Every color Tompel and his desk are drawn in. Nothing else is ever drawn. */
export const COLORS = {
  outline: [43, 29, 26],
  white: [
    [184, 186, 196],
    [224, 226, 232],
    [248, 248, 250],
  ],
  black: [
    [52, 46, 50],
    [76, 68, 72],
    [110, 100, 102],
  ],
  pink: [254, 191, 202],
  pinkDeep: [222, 140, 158],
  blush: [255, 210, 218],
  eye: [190, 230, 120],
  eyeLight: [222, 246, 170],
  eyeDark: [56, 90, 38],
  pupil: [30, 34, 26],
  red: [
    [130, 34, 36],
    [176, 50, 46],
    [214, 84, 72],
  ],
  brass: [
    [160, 112, 44],
    [214, 170, 70],
    [250, 222, 140],
  ],
  whisker: [236, 236, 242],
  keyboard: [
    [44, 44, 48],
    [64, 64, 70],
    [86, 86, 94],
  ],
  key: [
    [96, 96, 106],
    [128, 128, 140],
    [168, 168, 180],
  ],
  accent: [
    [222, 140, 158],
    [254, 191, 202],
    [255, 226, 232],
  ],
} as const satisfies Record<string, Color | Shades>;

/** A paw resting on the keys, pressing one, lifted ready, or up at his face washing it. */
export type PawState = "rest" | "down" | "up" | "face";

export interface Pose {
  leftPaw: PawState;
  rightPaw: PawState;
  eyes: "open" | "half" | "closed" | "happy";
  /** Where he's looking, each from -1 to 1: left or up is negative. */
  look: readonly [number, number];
  ears: "up" | "flat" | "twitch";
  /** The tail's sway, from -1 to 1. */
  tail: number;
  mouth: "closed" | "open" | "tongue";
  /** How far his head has dropped, in pixels. */
  head: number;
}

export const RESTING: Pose = {
  leftPaw: "rest",
  rightPaw: "rest",
  eyes: "open",
  look: [0, 0],
  ears: "up",
  tail: 0,
  mouth: "closed",
  head: 0,
};

/** A short name for a pose, the same for two poses that look the same. */
export function poseKey(pose: Pose): string {
  return [
    pose.leftPaw,
    pose.rightPaw,
    pose.eyes,
    pose.look.map((value) => clampUnit(value)).join(","),
    pose.ears,
    Math.round(pose.tail * 4),
    pose.mouth,
    pose.head,
  ].join("|");
}

type Mask = (x: number, y: number) => boolean;
type Shader = (x: number, y: number) => 0 | 1 | 2;

const clampUnit = (value: number) => Math.max(-1, Math.min(1, Math.round(value)));

const ellipse =
  (centerX: number, centerY: number, radiusX: number, radiusY: number): Mask =>
  (x, y) =>
    ((x + 0.5 - centerX) / radiusX) ** 2 + ((y + 0.5 - centerY) / radiusY) ** 2 <= 1;

/** Light from the top left on a rounded form: 0 shadow, 1 base, 2 light. */
function sphereShade(centerX: number, centerY: number, radiusX: number, radiusY: number, bias = 0): Shader {
  return (x, y) => {
    const normalX = (x + 0.5 - centerX) / radiusX;
    const normalY = (y + 0.5 - centerY) / radiusY;
    const normalZ = Math.sqrt(Math.max(0, 1 - normalX * normalX - normalY * normalY));
    const light = -0.5 * normalX - 0.62 * normalY + 0.6 * normalZ + bias;
    return light > 0.78 ? 2 : light < 0.22 ? 0 : 1;
  };
}

function triangle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): Mask {
  const side = (px: number, py: number, qx: number, qy: number, x: number, y: number) =>
    (qx - px) * (y - py) - (qy - py) * (x - px);
  return (x, y) => {
    const [sx, sy] = [x + 0.5, y + 0.5];
    const first = side(ax, ay, bx, by, sx, sy);
    const second = side(bx, by, cx, cy, sx, sy);
    const third = side(cx, cy, ax, ay, sx, sy);
    const negative = first < 0 || second < 0 || third < 0;
    const positive = first > 0 || second > 0 || third > 0;
    return !(negative && positive);
  };
}

const capsule =
  (ax: number, ay: number, bx: number, by: number, radius: number): Mask =>
  (x, y) => {
    const [dx, dy] = [bx - ax, by - ay];
    const along = Math.max(0, Math.min(1, ((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / (dx * dx + dy * dy)));
    return (x + 0.5 - ax - along * dx) ** 2 + (y + 0.5 - ay - along * dy) ** 2 <= radius * radius;
  };

interface Part {
  name: string;
}

/**
 * Draws Tompel in a pose: `WIDTH` by `HEIGHT` pixels of RGBA, clear around him. `only` draws just
 * the parts named, as the app icon does with his head.
 */
export function draw(pose: Pose = RESTING, only?: readonly string[]): Uint8ClampedArray<ArrayBuffer> {
  const owner = new Int16Array(WIDTH * HEIGHT).fill(-1);
  const color: (Color | null)[] = new Array(WIDTH * HEIGHT).fill(null);
  const parts: Part[] = [];
  const add = (name: string, mask: Mask, paint: (x: number, y: number) => Color | null) => {
    if (only && !only.includes(name)) return;
    const index = parts.length;
    parts.push({ name });
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (!mask(x, y)) continue;
        const painted = paint(x, y);
        if (!painted) continue;
        owner[y * WIDTH + x] = index;
        color[y * WIDTH + x] = painted;
      }
    }
  };
  const drop = pose.head;

  // His tail: behind everything, curling up on the viewer's right.
  const sway = pose.tail;
  const tail: [number, number, number][] = [];
  for (let step = 0; step <= 50; step++) {
    const t = step / 50;
    const u = 1 - t;
    const points = [
      [64, 66],
      [90, 64],
      [86 + sway * 4, 36],
      [78 + sway * 7, 24 - Math.abs(sway) * 2],
    ];
    const along = (axis: 0 | 1) =>
      u ** 3 * points[0][axis] + 3 * u * u * t * points[1][axis] + 3 * u * t * t * points[2][axis] + t ** 3 * points[3][axis];
    tail.push([along(0), along(1), 3.6 - t]);
  }
  add(
    "tail",
    (x, y) => tail.some(([px, py, radius]) => (x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 <= radius * radius),
    (x, y) => {
      let nearest = tail[0];
      let best = Infinity;
      for (const point of tail) {
        const distance = (x + 0.5 - point[0]) ** 2 + (y + 0.5 - point[1]) ** 2;
        if (distance < best) [best, nearest] = [distance, point];
      }
      const across = x + 0.5 - nearest[0];
      return COLORS.black[across < -1 ? 2 : across > 1.2 ? 0 : 1];
    },
  );

  const headMask: Mask = (x, y) => ellipse(48, 31 + drop, 22, 15)(x, y) || ellipse(48, 36 + drop, 24.5, 9.5)(x, y);

  // His body: a white chest, black flanks and haunches low down, shaded under his chin.
  const bodyShade = sphereShade(48, 58, 25, 18, 0.05);
  add("body", ellipse(48, 60, 25, 17), (x, y) => {
    const fromMiddle = Math.abs(x + 0.5 - 48);
    const black = fromMiddle > 13 + (y - 50) * 0.15 && y > 49;
    const underChin = headMask(x, y - 2) || headMask(x, y - 1);
    return (black ? COLORS.black : COLORS.white)[underChin ? 0 : bodyShade(x, y)];
  });

  // His collar and bell, between his chest and his chin.
  const collarTop = (x: number) => 47 + drop + 1.6 * (1 - ((x + 0.5 - 48) / 11) ** 2);
  add(
    "collar",
    (x, y) => Math.abs(x + 0.5 - 48) < 11 && y >= collarTop(x) && y < collarTop(x) + 3,
    (x, y) => {
      const row = y - Math.floor(collarTop(x));
      if (row === 1 && x % 3 === 0) return COLORS.white[2];
      return COLORS.red[row === 0 ? 2 : row === 2 ? 0 : 1];
    },
  );
  const bellTop = 51 + drop;
  const bellShade = sphereShade(48, bellTop + 1.5, 2.6, 2.6);
  add("bell", ellipse(48, bellTop + 1.5, 2.6, 2.6), (x, y) =>
    y === bellTop + 2 && (x === 47 || x === 48) ? COLORS.brass[0] : COLORS.brass[bellShade(x, y)],
  );

  // His head: wide and round, with cheek fluff, and his ears.
  const headShade = sphereShade(48, 31 + drop, 23, 16, 0.08);
  const ear = (side: -1 | 1) => {
    const flat = pose.ears === "flat";
    const twitch = pose.ears === "twitch" && side > 0;
    const tipX = 48 + side * (flat ? 22 : twitch ? 19 : 16);
    const tipY = (flat ? 15 : twitch ? 7 : 5) + drop;
    return {
      outer: triangle(48 + side * 6, 19 + drop, tipX, tipY, 48 + side * 21, 26 + drop),
      inner: triangle(48 + side * 9, 20 + drop, tipX - side * 0.8, tipY + 3.2, 48 + side * 18.5, 25 + drop),
    };
  };
  const ears = [ear(-1), ear(1)];
  const capBottom = (x: number) => 22 + drop + Math.abs(x + 0.5 - 48) * 0.42;
  const blaze: Mask = (x, y) => Math.abs(x + 0.5 - 48) < 1.5 + (y - 14 - drop) * 0.32 && y > 15 + drop;
  const patch = ellipse(54.5, 42 + drop, 2.0, 1.4);
  add(
    "ears",
    (x, y) => ears.some((each) => each.outer(x, y)),
    (x, y) => {
      if (ears.some((each) => each.inner(x, y))) return y < 18 + drop ? COLORS.pinkDeep : COLORS.pink;
      return COLORS.black[x < 48 ? 2 : 1];
    },
  );
  add("head", headMask, (x, y) => {
    const black = (y < capBottom(x) && !blaze(x, y)) || patch(x, y);
    return (black ? COLORS.black : COLORS.white)[headShade(x, y)];
  });

  // His keyboard: graphite, with one pink key; a key goes down under a paw pressing it.
  const keyboardTop = 65;
  const keyboardBottom = 76;
  const keyboardLeft = (y: number) => 24 - (y - keyboardTop) * 0.55;
  const keyboardRight = (y: number) => 72 + (y - keyboardTop) * 0.55;
  const paws: [-1 | 1, PawState][] = [
    [-1, pose.leftPaw],
    [1, pose.rightPaw],
  ];
  add(
    "keyboard",
    (x, y) => y >= keyboardTop && y <= keyboardBottom && x + 0.5 >= keyboardLeft(y) && x + 0.5 <= keyboardRight(y),
    (x, y) => {
      const row = Math.floor((y - keyboardTop - 1) / 3);
      const within = (y - keyboardTop - 1) % 3;
      if (y === keyboardTop) return COLORS.keyboard[2];
      if (y >= keyboardBottom - 1 || row > 2) return COLORS.keyboard[y === keyboardBottom ? 0 : 1];
      const left = keyboardLeft(y) + 1.6;
      const span = keyboardRight(y) - 1.6 - left;
      const position = ((x + 0.5 - left) / span) * 17;
      const column = Math.floor(position);
      if (x + 0.5 < left || x + 0.5 > left + span || position - column > 0.74) return COLORS.keyboard[1];
      const key = row === 0 && column === 16 ? COLORS.accent : COLORS.key;
      const pressed =
        row <= 1 && paws.some(([side, state]) => state === "down" && Math.abs(x + 0.5 - (48 + side * 12.5)) < 4.5);
      if (within === 2) return COLORS.keyboard[0];
      if (pressed) return key[0];
      return key[within === 0 ? 2 : 1];
    },
  );

  // His front legs and paws, from his chest to the keys, or up to his face.
  const pawFeet: { x: number; y: number; state: PawState }[] = [];
  for (const [side, state] of paws) {
    const footX = 48 + side * (state === "up" ? 13.5 : state === "face" ? 8 : 12.5);
    const footY = state === "up" ? 57 : state === "face" ? 45 + drop : state === "down" ? 67 : 66;
    const arm = capsule(48 + side * 8.5, 53 + drop, footX, footY - (state === "face" ? -1.5 : 1.5), 4.2);
    const foot = ellipse(footX, footY, 5.2, 3.4);
    const shade = sphereShade(footX, footY - (state === "face" ? 0 : 3), 7, 7, 0.12);
    pawFeet.push({ x: footX, y: footY, state });
    add(side < 0 ? "left paw" : "right paw", (x, y) => arm(x, y) || foot(x, y), (x, y) => COLORS.white[shade(x, y)]);
  }

  // The outline: every edge of a part against nothing, or against a part behind it.
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT ? -1 : owner[y * WIDTH + x]);
  const together: Record<string, string> = { head: "face", ears: "face", "left paw": "paw", "right paw": "paw" };
  const out = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const index = y * WIDTH + x;
      const mine = owner[index];
      let painted = color[index];
      if (mine >= 0) {
        const name = parts[mine].name;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const other = at(x + dx, y + dy);
          if (other === mine || other > mine) continue;
          const otherName = other >= 0 ? parts[other].name : "";
          if (together[name] && together[name] === together[otherName]) continue;
          painted = COLORS.outline;
          break;
        }
      }
      if (painted) out.set([...painted, 255], index * 4);
    }
  }
  const set = (x: number, y: number, painted: Color) => {
    if (x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT) out.set([...painted, 255], (y * WIDTH + x) * 4);
  };

  // Toes.
  for (const foot of pawFeet) {
    if (foot.state === "face" || (only && !only.some((name) => name.endsWith("paw")))) continue;
    const bottom = Math.round(foot.y + 2);
    for (const dx of [-2, 1]) {
      set(Math.round(foot.x + dx), bottom, COLORS.white[0]);
      set(Math.round(foot.x + dx), bottom + 1, COLORS.outline);
    }
  }

  // His eyes.
  const eyeTop = 31 + drop;
  const [lookX, lookY] = [clampUnit(pose.look[0]), clampUnit(pose.look[1])];
  for (const eyeLeft of [37, 52]) {
    if (pose.eyes === "closed" || pose.eyes === "happy") {
      const curve =
        pose.eyes === "happy"
          ? [[0, 1], [1, 0], [2, 0], [3, 0], [4, 1]]
          : [[0, 0], [1, 1], [2, 1], [3, 1], [4, 0]];
      for (const [dx, dy] of curve) set(eyeLeft + 1 + dx, eyeTop + 4 + dy, COLORS.outline);
      continue;
    }
    // Round, 7 by 8: a big pupil that follows his look, and a glint that stays where the light is.
    const shape = ["..kkk..", ".kgggk.", "kgggggk", "kgggggk", "kgggggk", "kgggggk", ".kgggk.", "..kkk.."];
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 7; column++) {
        const cell = shape[row][column];
        if (cell === ".") continue;
        let painted: Color = cell === "k" ? COLORS.outline : row >= 5 ? COLORS.eyeLight : row <= 1 ? COLORS.eyeDark : COLORS.eye;
        const pupilColumn = column - 2 - lookX;
        const pupilRow = row - 2 - lookY;
        const inPupil = pupilColumn >= 0 && pupilColumn <= 2 && pupilRow >= 0 && pupilRow <= 3;
        if (cell === "g" && inPupil && !(pupilRow === 3 && pupilColumn !== 1)) painted = COLORS.pupil;
        if (pose.eyes === "half" && row <= 3) painted = row === 3 ? COLORS.outline : COLORS.white[1];
        set(eyeLeft + column, eyeTop + row, painted);
      }
    }
    if (pose.eyes !== "half") {
      set(eyeLeft + 2 + lookX, eyeTop + 2 + lookY, COLORS.white[2]);
      set(eyeLeft + 4, eyeTop + 5, COLORS.white[2]);
    }
  }

  // His nose, mouth, blush and whiskers.
  const noseTop = 39 + drop;
  // Everything on the face is drawn in mirrored pairs about the line between columns 47 and 48.
  const pair = (offset: number, y: number, painted: Color) => {
    set(47 - offset, y, painted);
    set(48 + offset, y, painted);
  };
  pair(0, noseTop, COLORS.pink);
  pair(1, noseTop, COLORS.pink);
  pair(0, noseTop + 1, COLORS.pinkDeep);
  if (pose.mouth === "open") {
    for (const offset of [0, 1]) pair(offset, noseTop + 2, COLORS.outline);
    pair(2, noseTop + 3, COLORS.outline);
    for (const offset of [0, 1]) pair(offset, noseTop + 3, COLORS.pinkDeep);
    for (const offset of [0, 1]) pair(offset, noseTop + 4, COLORS.outline);
  } else {
    pair(0, noseTop + 2, COLORS.outline);
    pair(1, noseTop + 3, COLORS.outline);
    pair(2, noseTop + 3, COLORS.outline);
    pair(3, noseTop + 2, COLORS.outline);
    if (pose.mouth === "tongue") {
      pair(0, noseTop + 3, COLORS.pinkDeep);
      pair(0, noseTop + 4, COLORS.pink);
    }
  }
  pair(10, noseTop, COLORS.blush);
  pair(11, noseTop, COLORS.blush);
  for (const [x0, y0, x1, y1] of [
    [29, 38, 20, 36],
    [29, 40, 20, 41],
    [66, 38, 75, 36],
    [66, 40, 75, 41],
  ]) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let step = 0; step <= steps; step++) {
      const x = Math.round(x0 + ((x1 - x0) * step) / steps);
      const y = Math.round(y0 + drop + ((y1 - y0) * step) / steps);
      if (owner[y * WIDTH + x] === -1 || step > 2) set(x, y, COLORS.whisker);
    }
  }
  return out;
}
