// Tompel, drawn in code rather than from an image: shapes for the masses, fur where their edges
// break into tufts, shading from a light at the top left, an outline worked out from where the
// parts meet, and small stamps for the face. His look is the real cat's, as in Felterra: Tall
// Order: a semi-longhair with a white face, chest ruff and socks; black ears joined by a thin
// black band over a wide white forehead, the black reaching down round the outside of his left
// eye; black over his back, sides and haunches, with a white streak; a black plume of a tail;
// the spot by his mouth he's named for, and a smudge on his nose; pale yellow-green eyes; pale,
// furry inner ears; and his red collar, dotted white, with a red bell on a silver ring.
//
// Every pose is drawn from scratch by `draw`, which is fast enough to run once per new pose; the
// page keeps what it has drawn.
//
// `drawSmall` draws him at half the size, to sit on a taskbar: the same shapes, each pixel taking
// whatever is at the middle of the four it stands for, then outlined at its own size, and his face
// drawn anew in fewer pixels, as shrinking his eyes and whiskers would only blur them away.

export const WIDTH = 96;
export const HEIGHT = 80;
/** The small Tompel's size: half his own each way. */
export const SMALL_WIDTH = WIDTH / 2;
export const SMALL_HEIGHT = HEIGHT / 2;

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
  eye: [208, 214, 120],
  eyeLight: [236, 238, 170],
  eyeDark: [128, 140, 60],
  pupil: [30, 34, 26],
  red: [
    [130, 34, 36],
    [176, 50, 46],
    [214, 84, 72],
  ],
  whisker: [236, 236, 242],
  dust: [
    [168, 160, 166],
    [206, 200, 204],
    [236, 232, 234],
  ],
  accent: [
    [222, 140, 158],
    [254, 191, 202],
    [255, 226, 232],
  ],
} as const satisfies Record<string, Color | Shades>;

/**
 * A paw resting on the ground, lifted a little (kneading), raised high (about to stomp), slammed
 * down (squashed flat), or up at his face washing it.
 */
export type PawState = "rest" | "lift" | "up" | "down" | "face";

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
  /** Shaking with effort, one pixel left or right; the page moves the picture, so it's not drawn. */
  shake: number;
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
  shake: 0,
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

/** 0 between tufts, rising to 1 at each tuft's tip, `count` tufts round a full turn. */
function tuft(angle: number, count: number) {
  const turn = (((angle / (2 * Math.PI)) * count) % 1 + 1) % 1;
  return 1 - Math.abs(2 * turn - 1);
}

/** A steady pseudo-random number from 0 to 1 for each whole `seed`, so tufts differ but never flicker. */
function hash(seed: number) {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * An ellipse whose edge rounds into soft scallops of fur, like the edge of a cloud, where `furry`
 * says so (by angle: 0 is the viewer's right, a quarter turn is straight down). `depth` is how far
 * a scallop reaches, as a share of the radius; they vary a little, the same on both sides.
 */
function fluffy(
  centerX: number,
  centerY: number,
  radiusX: number,
  radiusY: number,
  count: number,
  depth: number,
  furry: (angle: number) => boolean = () => true,
): Mask {
  return (x, y) => {
    const dx = (x + 0.5 - centerX) / radiusX;
    const dy = (y + 0.5 - centerY) / radiusY;
    const angle = Math.atan2(dy, dx);
    if (!furry(angle)) return Math.hypot(dx, dy) <= 1;
    // Measured from straight down on either side, so the tufts mirror.
    const mirrored = Math.atan2(Math.abs(dx), dy);
    const turn = (mirrored / (2 * Math.PI)) * count;
    const length = 0.8 + 0.2 * hash(Math.floor(turn) + count * 7);
    const across = 2 * (((turn % 1) + 1) % 1) - 1;
    const reach = 1 - depth + depth * length * Math.sqrt(1 - across * across);
    return Math.hypot(dx, dy) <= reach;
  };
}

/** Shading broken into clumps, so the boundary between light and shadow reads as fur. */
function furShade(shade: Shader, centerX: number, centerY: number, count: number): Shader {
  return (x, y) => {
    const angle = Math.atan2(y + 0.5 - centerY, x + 0.5 - centerX);
    const level = shade(x, y);
    const clump = tuft(angle, count);
    if (level === 1 && clump > 0.85 && (x + y) % 3 === 0) return 2;
    if (level === 2 && clump < 0.12) return 1;
    return level;
  };
}

interface Part {
  name: string;
}

/**
 * Draws Tompel in a pose: `WIDTH` by `HEIGHT` pixels of RGBA, clear around him. `only` draws just
 * the parts named, as the app icon does with his head.
 */
export function draw(pose: Pose = RESTING, only?: readonly string[]): Uint8ClampedArray<ArrayBuffer> {
  return render(pose, only, false);
}

/** Draws the small Tompel in a pose: `SMALL_WIDTH` by `SMALL_HEIGHT` pixels of RGBA. */
export function drawSmall(pose: Pose = RESTING): Uint8ClampedArray<ArrayBuffer> {
  return render(pose, undefined, true);
}

function render(pose: Pose, only: readonly string[] | undefined, small: boolean): Uint8ClampedArray<ArrayBuffer> {
  const [width, height] = small ? [SMALL_WIDTH, SMALL_HEIGHT] : [WIDTH, HEIGHT];
  // Where a pixel's middle falls among his own pixels: small pixels stand for two by two of them.
  // The shapes add half a pixel themselves.
  const sample = (at: number) => (small ? at * 2 + 0.5 : at);
  const owner = new Int16Array(width * height).fill(-1);
  const color: (Color | null)[] = new Array(width * height).fill(null);
  const parts: Part[] = [];
  const add = (name: string, mask: Mask, paint: (x: number, y: number) => Color | null) => {
    if (only && !only.includes(name)) return;
    const index = parts.length;
    parts.push({ name });
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!mask(sample(x), sample(y))) continue;
        const painted = paint(sample(x), sample(y));
        if (!painted) continue;
        owner[y * width + x] = index;
        color[y * width + x] = painted;
      }
    }
  };
  const drop = pose.head;

  // His tail: a black plume behind everything, like a feather duster: thin where it leaves his
  // body, filling out along its length to a full, rounded tip, its edge in soft scallops that
  // alternate side to side, with lighter strands running along it. It curls up on the viewer's
  // right.
  const sway = pose.tail;
  const tail: { x: number; y: number; radius: number; t: number; dx: number; dy: number }[] = [];
  const points = [
    [60, 73],
    [88, 77],
    [93 + sway * 3, 46],
    [80 + sway * 8, 30 - Math.abs(sway) * 2],
  ];
  const bezier = (t: number, axis: 0 | 1) => {
    const u = 1 - t;
    return u ** 3 * points[0][axis] + 3 * u * u * t * points[1][axis] + 3 * u * t * t * points[2][axis] + t ** 3 * points[3][axis];
  };
  for (let step = 0; step <= 60; step++) {
    const t = step / 60;
    const full = 2 + 6 * Math.sin((Math.PI / 2) * Math.min(1, t / 0.8)) ** 2;
    const radius = full * (t > 0.88 ? 1 - (t - 0.88) * 1.2 : 1);
    const [x, y] = [bezier(t, 0), bezier(t, 1)];
    const [ahead, behind] = [Math.min(1, t + 0.02), Math.max(0, t - 0.02)];
    const [dx, dy] = [bezier(ahead, 0) - bezier(behind, 0), bezier(ahead, 1) - bezier(behind, 1)];
    const length = Math.hypot(dx, dy) || 1;
    tail.push({ x, y, radius, t, dx: dx / length, dy: dy / length });
  }
  const nearestOnTail = (x: number, y: number) => {
    let nearest = tail[0];
    let best = Infinity;
    for (const point of tail) {
      const distance = (x + 0.5 - point.x) ** 2 + (y + 0.5 - point.y) ** 2;
      if (distance < best) [best, nearest] = [distance, point];
    }
    const [offsetX, offsetY] = [x + 0.5 - nearest.x, y + 0.5 - nearest.y];
    const side = nearest.dx * offsetY - nearest.dy * offsetX > 0 ? 1 : -1;
    return { point: nearest, distance: Math.sqrt(best), side, offsetX, offsetY };
  };
  // Tufts swept back toward the tip: each grows along the tail and ends in a soft point.
  const tailReach = (point: (typeof tail)[number], side: number) => {
    const phase = (point.t * 9 + (side > 0 ? 0.5 : 0)) % 1;
    return point.radius * (0.78 + 0.3 * phase ** 1.8);
  };
  add(
    "tail",
    (x, y) => {
      const { point, distance, side } = nearestOnTail(x, y);
      return distance <= tailReach(point, side);
    },
    (x, y) => {
      const { point, distance, side, offsetX, offsetY } = nearestOnTail(x, y);
      const outward = distance > 0.01 ? (-0.6 * offsetX - 0.75 * offsetY) / distance : 0;
      const share = distance / point.radius;
      let level: 0 | 1 | 2 = outward > 0.3 && share > 0.35 ? 2 : outward < -0.4 && share > 0.5 ? 0 : 1;
      // Strands: long light lines running along the plume, broken where one tuft meets the next.
      const across = side * share;
      const onStrand = [-0.55, 0.05, 0.5].some((line) => Math.abs(across - line) < 0.13);
      if (level === 1 && onStrand && (point.t * 9 + (across > 0 ? 0.3 : 0.8)) % 1 < 0.7 && point.t > 0.2) level = 2;
      return COLORS.black[level];
    },
  );

  // A round head, and big soft cheek ruffs out to the sides.
  const headMask: Mask = (x, y) =>
    ellipse(48, 31 + drop, 21.5, 15)(x, y) ||
    fluffy(48, 37 + drop, 28.5, 12, 12, 0.26, (angle) => Math.abs(Math.sin(angle)) < 0.9 || angle > 0)(x, y);

  // His bib: white fur hanging from under his chin to the middle of his chest, its bottom edge in
  // soft scallops. Its mask comes first, as it casts a shadow on his belly.
  const bibMask = fluffy(48, 51 + drop, 16.5, 12, 14, 0.2, (angle) => angle > 0.3 && angle < Math.PI - 0.3);

  // His body, sitting: pear-shaped, slim at the chest and wide at the bottom, black over his back
  // and sides with a white belly down the front.
  const bodyShade = furShade(sphereShade(48, 62, 24, 17, 0.05), 48, 62, 16);
  const bodyMask: Mask = (x, y) =>
    fluffy(48, 57, 18.5, 11.5, 12, 0.12, (angle) => Math.abs(Math.cos(angle)) > 0.5)(x, y) ||
    fluffy(48, 69, 24, 10, 14, 0.12, (angle) => angle < 0.9 || angle > Math.PI - 0.9)(x, y);
  add("body", bodyMask, (x, y) => {
    const fromMiddle = Math.abs(x + 0.5 - 48);
    const black = fromMiddle > 8 + Math.max(0, y - 52) * 0.3;
    // The white streak across his right flank.
    if (black && x < 38 && Math.abs(y - (57 + (38 - x) * 0.45)) < 0.9) return COLORS.white[1];
    // The bib's shadow on his belly.
    if (!black && !bibMask(x, y) && (bibMask(x, y - 1) || bibMask(x, y - 2))) return COLORS.white[0];
    return (black ? COLORS.black : COLORS.white)[bodyShade(x, y)];
  });
  // His haunches: big rounded black thighs low on either side, each with a white sock of a hind
  // paw tucked in front of it.
  for (const side of [-1, 1]) {
    const centerX = 48 + side * 15.5;
    const thighShade = furShade(sphereShade(centerX, 70, 11, 8, 0.05), centerX, 70, 10);
    add("haunches", fluffy(centerX, 71, 11, 7.5, 10, 0.12, (angle) => angle < 0), (x, y) =>
      COLORS.black[thighShade(x, y)],
    );
  }
  for (const side of [-1, 1]) {
    const footShade = sphereShade(48 + side * 19, 75, 5, 4, 0.1);
    add("hind feet", ellipse(48 + side * 19.5, 76.5, 5, 2.8), (x, y) => COLORS.white[footShade(x, y)]);
  }

  // His front legs and paws: down to the ground, or raised, or slammed flat, or up at his face.
  // A paw on the ground comes down from under his bib, edged softly up the leg; a raised one comes
  // out in front of his bib and head as well.
  const paws: [-1 | 1, PawState][] = [
    [-1, pose.leftPaw],
    [1, pose.rightPaw],
  ];
  const pawFeet: { x: number; y: number; state: PawState }[] = [];
  const pawParts: {
    name: string;
    raised: boolean;
    foot: Mask;
    mask: Mask;
    paint: (x: number, y: number) => Color;
  }[] = [];
  for (const [side, state] of paws) {
    const reach = { rest: 6, lift: 6, up: 10, down: 6.5, face: 8 }[state];
    const footX = 48 + side * reach;
    const footY = { rest: 75, lift: 70.5, up: 61, down: 76, face: 45 + drop }[state];
    const shoulderY = 55 + drop;
    const arm = capsule(48 + side * 6, shoulderY, footX, footY + (state === "face" ? 1.5 : -1.5), 3.9);
    const foot = state === "down" ? ellipse(footX, footY, 4.8, 2.6) : ellipse(footX, footY, 4.4, 3.2);
    const shade = sphereShade(footX, footY - (state === "face" ? 0 : 3), 7, 7, 0.12);
    pawFeet.push({ x: footX, y: footY, state });
    pawParts.push({
      name: side < 0 ? "left paw" : "right paw",
      raised: state === "up" || state === "face",
      foot,
      mask: (x, y) => arm(x, y) || foot(x, y),
      // A shadowed crease where the leg meets the paw, so the paw reads as a paw.
      paint: (x, y) =>
        state !== "face" && foot(x, y) && !foot(x, y - 1) && arm(x, y - 1) ? COLORS.white[0] : COLORS.white[shade(x, y)],
    });
  }
  // His front legs come down from under his bib, as a sitting cat's do.
  for (const paw of pawParts) if (!paw.raised) add(paw.name, paw.mask, paw.paint);
  const bibShade = furShade(sphereShade(48, 50 + drop, 17, 12, 0.12), 48, 50 + drop, 12);
  add("ruff", bibMask, (x, y) => {
    if (headMask(x, y - 2) || headMask(x, y - 1)) return COLORS.white[0];
    return COLORS.white[bibShade(x, y)];
  });

  // His collar and bell, just under his chin.
  const collarTop = (x: number) => 46 + drop + 1.6 * (1 - ((x + 0.5 - 48) / 11) ** 2);
  add(
    "collar",
    // Four of his pixels deep when small, so it's still two rows, not one lost to its outline.
    (x, y) => Math.abs(x + 0.5 - 48) < 11 && y >= collarTop(x) - (small ? 0.5 : 0) && y < collarTop(x) + (small ? 3.5 : 3),
    (x, y) => {
      const row = y - Math.floor(collarTop(x));
      if (row === 1 && x % 3 === 0) return COLORS.white[2];
      return COLORS.red[row === 0 ? 2 : row === 2 ? 0 : 1];
    },
  );
  // His bell, red like the collar, on a little silver ring.
  const bellTop = 51 + drop;
  const bellShade = sphereShade(48, bellTop + 1.5, 2.6, 2.6);
  add("bell", (x, y) => ellipse(48, bellTop + 1.5, 2.6, 2.6)(x, y) || ((x === 47 || x === 48) && y === bellTop - 1), (x, y) =>
    y === bellTop - 1 ? COLORS.white[0] : y === bellTop + 2 && (x === 47 || x === 48) ? COLORS.red[0] : COLORS.red[bellShade(x, y)],
  );

  // His head: wide and round, with big tufted cheeks, and his ears.
  const headShade = furShade(sphereShade(48, 31 + drop, 23, 16, 0.08), 48, 34 + drop, 22);
  const ear = (side: -1 | 1) => {
    const flat = pose.ears === "flat";
    const twitch = pose.ears === "twitch" && side > 0;
    const tipX = 48 + side * (flat ? 22 : twitch ? 19 : 16);
    const tipY = (flat ? 15 : twitch ? 7 : 5) + drop;
    return {
      outer: triangle(48 + side * 6, 19 + drop, tipX, tipY, 48 + side * 21, 26 + drop),
      inner: triangle(48 + side * 9, 20 + drop, tipX - side * 0.8, tipY + 3.2, 48 + side * 18.5, 25 + drop),
      // Long white fur growing out of each ear, toward its middle.
      tuftAt: (x: number, y: number) => {
        const along = (y - tipY) / (24 + drop - tipY);
        const middle = tipX + (48 + side * 13 - tipX) * along;
        return along > 0.45 && Math.abs(x + 0.5 - middle) < 0.8 + along * 0.6 && (x + y) % 2 === 0;
      },
    };
  };
  const ears = [ear(-1), ear(1)];
  // A thin black band joining his ears, over a wide white forehead; on his left (the viewer's
  // right) the black comes down round the outside of his eye, on his right only to its corner.
  const capBottom = (x: number) => 21.5 + drop + ((x + 0.5 - 48) / 21) ** 2 * 7;
  const blaze: Mask = (x, y) => Math.abs(x + 0.5 - 48) < (y - 18 - drop) * 1.1;
  const sides: Mask = (x, y) => ellipse(64, 26 + drop, 6, 8.5)(x, y) || ellipse(31.5, 24.5 + drop, 4.5, 5)(x, y);
  const patch: Mask = (x, y) => (x === 53 || x === 54) && (y === 41 + drop || y === 42 + drop);
  add(
    "ears",
    (x, y) => ears.some((each) => each.outer(x, y)),
    (x, y) => {
      if (ears.some((each) => each.inner(x, y))) {
        // Pale and furry inside, only a little pink deep at the base.
        if (ears.some((each) => each.tuftAt(x, y))) return COLORS.white[2];
        return y > 22 + drop ? COLORS.pink : COLORS.white[0];
      }
      return COLORS.black[x < 48 ? 2 : 1];
    },
  );
  add("head", headMask, (x, y) => {
    const black = (y < capBottom(x) && !blaze(x, y)) || sides(x, y) || patch(x, y);
    return (black ? COLORS.black : COLORS.white)[headShade(x, y)];
  });

  // A raised paw stands out from his chest with a full outline.
  const raised = pawParts.filter((paw) => paw.raised).map((paw) => paw.name);
  for (const paw of pawParts) if (paw.raised) add(paw.name, paw.mask, paw.paint);

  // The outline: every edge of a part against nothing, or against a part behind it.
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : owner[y * width + x]);
  const together: Record<string, string> = {
    head: "face",
    ears: "face",
    "left paw": "paw",
    "right paw": "paw",
    // Small, an outline between them would leave no collar at all.
    ...(small ? { collar: "neck", bell: "neck", ruff: "neck" } : {}),
  };
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const mine = owner[index];
      let painted = color[index];
      if (mine >= 0) {
        const name = parts[mine].name;
        const own = painted;
        // The dark outline wherever this part meets nothing or a part behind it, except that
        // white fur over white fur is edged in its own shadow, so his ruff and resting legs read
        // as fur on his chest rather than cut-outs. Nothing beats an edge against empty space.
        let edge = "none" as "none" | "soft" | "hard";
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
          const neighbor = other >= 0 ? color[(y + dy) * width + x + dx] : null;
          const whiteOnWhite = COLORS.white.includes(own as never) && COLORS.white.includes(neighbor as never);
          // A resting leg tucks under his ruff, but the paw at its end keeps its outline, or it
          // would vanish into his white chest.
          const paw = pawParts.find((part) => part.name === name);
          const tucked = name === "ruff" || (paw !== undefined && !paw.raised && !paw.foot(sample(x), sample(y)));
          // His haunches grow out of his black sides, so black on black is edged in shadow too.
          const blackOnBlack = COLORS.black.includes(own as never) && COLORS.black.includes(neighbor as never);
          const soft = (whiteOnWhite && tucked && otherName !== "head") || (blackOnBlack && name === "haunches");
          edge = soft && edge !== "hard" ? "soft" : "hard";
        }
        const shadow = COLORS.black.includes(own as never) ? COLORS.black[0] : COLORS.white[0];
        if (edge !== "none") painted = edge === "soft" ? shadow : COLORS.outline;
      }
      if (painted) out.set([...painted, 255], index * 4);
    }
  }
  const set = (x: number, y: number, painted: Color) => {
    if (x >= 0 && y >= 0 && x < width && y < height) out.set([...painted, 255], (y * width + x) * 4);
  };
  if (small) {
    drawSmallFace(pose, set, (x, y) => owner[y * width + x] === -1);
    return out;
  }

  // Toes.
  for (const foot of pawFeet) {
    if (foot.state === "face" || (only && !only.some((name) => name.endsWith("paw")))) continue;
    const bottom = Math.round(foot.y + (foot.state === "down" ? 2.6 : 3.2) - 2);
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
    // Round, 7 by 8: a pupil that follows his look, and a glint that stays where the light is.
    const shape = ["..kkk..", ".kgggk.", "kgggggk", "kgggggk", "kgggggk", "kgggggk", ".kgggk.", "..kkk.."];
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 7; column++) {
        const cell = shape[row][column];
        if (cell === ".") continue;
        let painted: Color = cell === "k" ? COLORS.outline : row >= 5 ? COLORS.eyeLight : row <= 1 ? COLORS.eyeDark : COLORS.eye;
        const pupilColumn = column - 2 - lookX;
        const pupilRow = row - 2 - lookY;
        // A smaller, rounded pupil, so the pale iris shows all round it as in the real cat.
        const inPupil = pupilColumn >= 0 && pupilColumn <= 2 && pupilRow >= 1 && pupilRow <= 4;
        const corner = (pupilRow === 1 || pupilRow === 4) && pupilColumn !== 1;
        if (cell === "g" && inPupil && !corner) painted = COLORS.pupil;
        if (pose.eyes === "half" && row <= 3) painted = row === 3 ? COLORS.outline : COLORS.white[1];
        set(eyeLeft + column, eyeTop + row, painted);
      }
    }
    if (pose.eyes !== "half") {
      set(eyeLeft + 2 + lookX, eyeTop + 4 + lookY, COLORS.white[2]);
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
  // The smudge on his nose, on his right.
  set(46, noseTop, COLORS.black[0]);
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

/**
 * The small Tompel's face, drawn by hand at his size: eyes four pixels square with a pupil that
 * follows his look, a pink nose, his mouth, the spot he's named for, blush, and a whisker or two
 * out past his cheeks. Mirrored about the line between columns 23 and 24, as the big face is about
 * 47 and 48.
 */
function drawSmallFace(pose: Pose, set: (x: number, y: number, painted: Color) => void, bare: (x: number, y: number) => boolean) {
  const drop = Math.round(pose.head / 2);
  const pair = (offset: number, y: number, painted: Color) => {
    set(23 - offset, y, painted);
    set(24 + offset, y, painted);
  };
  const eyeTop = 15 + drop;
  const [lookX, lookY] = [clampUnit(pose.look[0]), clampUnit(pose.look[1])];
  for (const eyeLeft of [18, 26]) {
    if (pose.eyes === "closed" || pose.eyes === "happy") {
      const curve = pose.eyes === "happy" ? [[0, 2], [1, 1], [2, 1], [3, 2]] : [[0, 1], [1, 2], [2, 2], [3, 1]];
      for (const [dx, dy] of curve) set(eyeLeft + dx, eyeTop + dy, COLORS.outline);
      continue;
    }
    const shape = [".kk.", "kggk", "kggk", ".kk."];
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        const cell = shape[row][column];
        if (cell === ".") continue;
        let painted: Color = cell === "k" ? COLORS.outline : row === 1 ? COLORS.eye : COLORS.eyeLight;
        // A pupil a pixel wide, toward the side he's looking, or toward his nose looking ahead.
        const pupilColumn = lookX < 0 ? 1 : lookX > 0 ? 2 : eyeLeft < 24 ? 2 : 1;
        const pupilRow = lookY < 0 ? 1 : 2;
        if (cell === "g" && column === pupilColumn && (row === pupilRow || lookY === 0)) painted = COLORS.pupil;
        if (pose.eyes === "half" && row <= 1) painted = row === 1 ? COLORS.outline : COLORS.white[1];
        set(eyeLeft + column, eyeTop + row, painted);
      }
    }
  }

  const noseTop = 19 + drop;
  pair(0, noseTop, COLORS.pink);
  if (pose.mouth === "open" || pose.mouth === "tongue") {
    pair(0, noseTop + 1, COLORS.outline);
    pair(0, noseTop + 2, pose.mouth === "tongue" ? COLORS.pink : COLORS.pinkDeep);
    pair(1, noseTop + 2, COLORS.outline);
  } else {
    pair(1, noseTop + 1, COLORS.outline);
  }
  // The spot he's named for, by his mouth on his left.
  set(26, noseTop + 1, COLORS.black[0]);
  pair(5, noseTop, COLORS.blush);
  for (const [x0, y0, x1, y1] of [
    [14, 18, 9, 17],
    [14, 20, 9, 21],
    [33, 18, 38, 17],
    [33, 20, 38, 21],
  ]) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let step = 0; step <= steps; step++) {
      const x = Math.round(x0 + ((x1 - x0) * step) / steps);
      const y = Math.round(y0 + drop + ((y1 - y0) * step) / steps);
      if (bare(x, y) || step > 1) set(x, y, COLORS.whisker);
    }
  }
}
