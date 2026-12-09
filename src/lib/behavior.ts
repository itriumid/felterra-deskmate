// What Tompel is up to from moment to moment. It knows only the time and what it's told: that a
// key went down, that something was clicked, that he was petted, roughly where the cursor is.
// Asked for a pose at a time, it answers; nothing here touches the screen, so the tests can run
// a whole afternoon of it in a moment.

import { RESTING, type PawState, type Pose } from "./art/tompel.ts";

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

/** How long without any typing or clicking before he dozes off. */
export const SLEEP_AFTER = 3 * MINUTE;
/** Typing counts as still going for this long after the last key. */
const TYPING_LINGERS = 1.2 * SECOND;
/**
 * How hard he goes at it depends on how fast you type, measured over the last second: slowly, he
 * kneads ("makes biscuits"); at an ordinary pace, he stomps; fast, he's in a frenzy.
 */
export type Typing = "knead" | "stomp" | "frenzy";
const STOMP_FROM = 2.5;
const FRENZY_FROM = 7;
/** How long a paw stays down, for each. */
const PRESS: Record<Typing, number> = { knead: 180, stomp: 120, frenzy: 80 };
/** How long he sits still after typing stops before finding something else to do. */
const IDLE_AFTER = 8 * SECOND;
/** Past this he gets drowsy. */
const DROWSY_AFTER = 90 * SECOND;

type Action = "groom" | "yawn" | "look-around" | "ear-flick" | "stretch-paw";

const ACTIONS: { name: Action; length: number; weight: number }[] = [
  { name: "groom", length: 3.2 * SECOND, weight: 3 },
  { name: "yawn", length: 1.6 * SECOND, weight: 2 },
  { name: "look-around", length: 2.6 * SECOND, weight: 3 },
  { name: "ear-flick", length: 0.4 * SECOND, weight: 2 },
  { name: "stretch-paw", length: 1.4 * SECOND, weight: 1 },
];

export type EffectKind = "z" | "heart" | "dust" | "note";

/** Something drawn around him for a moment: a Z while he sleeps, a heart when he's petted. */
export interface Effect {
  kind: EffectKind;
  from: number;
  /** Where it starts, in his canvas's pixels. */
  x: number;
  y: number;
  /** Bigger, for a frenzy. */
  big?: boolean;
}

export const EFFECT_LIFETIME: Record<EffectKind, number> = {
  z: 2.4 * SECOND,
  heart: 1.4 * SECOND,
  dust: 0.35 * SECOND,
  note: 1.6 * SECOND,
};

/** How long he waves goodbye before he's put away or the app quits. The backend waits as long. */
export const WAVE_LENGTH = 1.6 * SECOND;

export class Deskmate {
  private lastActivity: number;
  private lastKey = -Infinity;
  private recentKeys: number[] = [];
  private pressSide: -1 | 1 = 1;
  private pressUntil = -Infinity;
  private action: { name: Action; from: number; until: number } | null = null;
  private nextAction: number;
  private nextBlink: number;
  private blinkUntil = -Infinity;
  private happyUntil = -Infinity;
  private startledUntil = -Infinity;
  private twitchUntil = -Infinity;
  private callingUntil = -Infinity;
  private wavingUntil = -Infinity;
  private nextZ = -Infinity;
  private nextNote = -Infinity;
  private cursorLook: [number, number] = [0, 0];
  effects: Effect[] = [];

  private random: () => number;

  constructor(now: number, random: () => number = Math.random) {
    this.random = random;
    this.lastActivity = now;
    this.nextAction = now + IDLE_AFTER + this.between(4, 10) * SECOND;
    this.nextBlink = now + this.between(2, 5) * SECOND;
  }

  private between(low: number, high: number) {
    return low + this.random() * (high - low);
  }

  asleep(now: number) {
    return now - this.lastActivity >= SLEEP_AFTER && now >= this.callingUntil;
  }

  typing(now: number) {
    return now - this.lastKey < TYPING_LINGERS;
  }

  private wake(now: number) {
    if (this.asleep(now)) {
      this.startledUntil = now + 0.7 * SECOND;
      this.effects = this.effects.filter((effect) => effect.kind !== "z");
    }
    this.lastActivity = now;
    this.action = null;
    this.nextAction = now + IDLE_AFTER + this.between(2, 8) * SECOND;
  }

  /** How he's typing along, from how many keys went down in the last second. */
  typingStyle(now: number): Typing {
    const rate = this.recentKeys.filter((time) => now - time < SECOND).length;
    return rate >= FRENZY_FROM ? "frenzy" : rate >= STOMP_FROM ? "stomp" : "knead";
  }

  /** A key went down somewhere. */
  key(now: number) {
    this.wake(now);
    this.lastKey = now;
    this.recentKeys = [...this.recentKeys.filter((time) => now - time < SECOND), now];
    const style = this.typingStyle(now);
    this.pressSide = this.pressSide === 1 ? -1 : 1;
    this.pressUntil = now + PRESS[style];
    if (style !== "knead") {
      const x = 48 + this.pressSide * 8;
      this.effects.push({ kind: "dust", from: now, x, y: 24 + 78, big: style === "frenzy" });
    }
  }

  /** Something was clicked somewhere. */
  click(now: number) {
    this.wake(now);
    this.twitchUntil = now + 0.25 * SECOND;
  }

  /** You clicked him. */
  pet(now: number) {
    this.wake(now);
    this.happyUntil = now + 1.4 * SECOND;
    this.effects.push({ kind: "heart", from: now, x: 48 + this.between(-10, 10), y: 24 + 8 });
  }

  /** He wants your attention: a timer ran out, or it's time for a break. */
  call(now: number, length = 2.5 * SECOND) {
    this.wake(now);
    this.callingUntil = now + length;
    this.nextNote = now;
  }

  /** He's being put away, or the app is quitting: he waves goodbye. */
  wave(now: number) {
    this.wake(now);
    this.wavingUntil = now + WAVE_LENGTH;
  }

  waving(now: number) {
    return now < this.wavingUntil;
  }

  /** Where the cursor is from his head, each from -1 to 1; ignored while he types or sleeps. */
  lookAt(direction: [number, number]) {
    this.cursorLook = direction;
  }

  pose(now: number): Pose {
    this.effects = this.effects.filter((effect) => now - effect.from < EFFECT_LIFETIME[effect.kind]);
    if (this.asleep(now)) return this.sleeping(now);

    const pose: Pose = { ...RESTING, look: this.cursorLook };
    const sinceActivity = now - this.lastActivity;
    pose.tail = Math.sin(now / 700) * 0.6;

    if (now >= this.nextBlink) {
      this.blinkUntil = now + 140;
      this.nextBlink = now + this.between(2.5, 6) * SECOND;
    }
    if (now < this.blinkUntil) pose.eyes = "closed";
    else if (sinceActivity > DROWSY_AFTER) pose.eyes = "half";

    if (this.typing(now)) {
      const style = this.typingStyle(now);
      const pressing = now < this.pressUntil;
      let [pressed, lifted]: [PawState, PawState] = pressing ? ["down", "up"] : ["rest", "up"];
      if (style === "knead") {
        [pressed, lifted] = ["rest", "lift"];
        pose.eyes = "happy";
      } else {
        pose.look = [0, 1];
        pose.head = pressing ? 1 : 0;
      }
      if (style === "frenzy") {
        pose.ears = "flat";
        pose.mouth = "open";
        pose.shake = pressing ? this.pressSide : 0;
      }
      if (this.pressSide < 0) [pose.leftPaw, pose.rightPaw] = [pressed, lifted];
      else [pose.leftPaw, pose.rightPaw] = [lifted, pressed];
    } else if (now >= this.callingUntil && sinceActivity >= IDLE_AFTER) {
      this.idle(now, pose);
    }

    if (now < this.twitchUntil) pose.ears = "twitch";
    if (now < this.startledUntil) {
      pose.eyes = "open";
      pose.ears = "up";
      pose.look = [0, 0];
    }
    if (now < this.callingUntil) {
      pose.eyes = "open";
      pose.look = [0, 0];
      pose.mouth = Math.floor((this.callingUntil - now) / 500) % 2 === 0 ? "open" : "closed";
      pose.tail = Math.sin(now / 160) * 0.9;
      if (now >= this.nextNote) {
        this.effects.push({ kind: "note", from: now, x: 66 + this.between(0, 8), y: 24 + 18 });
        this.nextNote = now + 0.8 * SECOND;
      }
    }
    if (now < this.happyUntil) {
      pose.eyes = "happy";
      pose.mouth = "open";
      pose.tail = Math.sin(now / 130) * 0.9;
    }
    if (now < this.wavingUntil) {
      // His right paw high, swinging out and back, with the other on the ground.
      const swing = Math.floor((this.wavingUntil - now) / 220) % 2 === 0;
      pose.leftPaw = "rest";
      pose.rightPaw = swing ? "up" : "lift";
      pose.eyes = "happy";
      pose.mouth = "open";
      pose.ears = "up";
      pose.look = [0, 0];
      pose.head = 0;
      pose.shake = 0;
      pose.tail = Math.sin(now / 160) * 0.9;
    }
    return pose;
  }

  private idle(now: number, pose: Pose) {
    if (this.action && now >= this.action.until) {
      this.action = null;
      this.nextAction = now + this.between(6, 14) * SECOND;
    }
    if (!this.action && now >= this.nextAction) {
      const total = ACTIONS.reduce((sum, action) => sum + action.weight, 0);
      let pick = this.random() * total;
      const chosen = ACTIONS.find((action) => (pick -= action.weight) < 0) ?? ACTIONS[0];
      this.action = { name: chosen.name, from: now, until: now + chosen.length };
    }
    if (!this.action) return;
    const elapsed = now - this.action.from;
    switch (this.action.name) {
      case "groom": {
        const stroke = Math.floor(elapsed / 320) % 2 === 0;
        pose.leftPaw = "face";
        pose.eyes = "closed";
        pose.mouth = stroke ? "tongue" : "closed";
        pose.head = stroke ? 1 : 0;
        break;
      }
      case "yawn":
        pose.eyes = "closed";
        pose.ears = "flat";
        pose.mouth = elapsed > 200 && elapsed < 1300 ? "open" : "closed";
        pose.head = elapsed > 300 && elapsed < 1200 ? 1 : 0;
        break;
      case "look-around":
        pose.look = elapsed < 900 ? [-1, 0] : elapsed < 1800 ? [1, 0] : [0, -1];
        break;
      case "ear-flick":
        pose.ears = "twitch";
        break;
      case "stretch-paw":
        pose.rightPaw = elapsed < 1000 ? "up" : "rest";
        pose.eyes = "happy";
        break;
    }
  }

  private sleeping(now: number): Pose {
    if (now >= this.nextZ) {
      this.effects.push({ kind: "z", from: now, x: 64, y: 24 + 14 });
      this.nextZ = now + 1.6 * SECOND;
    }
    const breath = Math.sin(now / 1400);
    return {
      ...RESTING,
      eyes: "closed",
      ears: "flat",
      head: breath > 0.3 ? 3 : 2,
      tail: Math.sin(now / 2200) * 0.3,
    };
  }

  /** How soon the picture could change: often while he's moving, rarely while he sleeps. */
  frameDelay(now: number) {
    if (this.waving(now)) return 30;
    if (this.asleep(now)) return 250;
    return this.typing(now) ? 30 : 100;
  }
}

/** A stretch with nothing done this long counts as a break, and starts the count of work again. */
export const BREAK_LENGTH = 5 * MINUTE;

/** Something he calls you about: a timer that ran out, or a break that's due. */
export type Reminder = "timer" | "break";

/**
 * His timer and break reminders. Like `Deskmate`, it knows only the time and what it's told: a
 * timer started or stopped, some work done, a break taken. Asked what's due at a time, it says.
 */
export class Reminders {
  /** When the running timer ends, or null with none running. */
  timerEnds: number | null = null;
  private workStarted: number;
  private lastWork: number;

  constructor(now: number) {
    this.workStarted = now;
    this.lastWork = now;
  }

  /** Starts a timer for `minutes`, in place of any running; zero stops it. */
  startTimer(now: number, minutes: number) {
    this.timerEnds = minutes > 0 ? now + minutes * MINUTE : null;
  }

  /** A key or a click: work, and after a long enough stretch without any, the start of more. */
  worked(now: number) {
    if (now - this.lastWork >= BREAK_LENGTH) this.workStarted = now;
    this.lastWork = now;
  }

  /** You stretched when he asked: the count of work starts again. */
  tookBreak(now: number) {
    this.workStarted = now;
  }

  /**
   * What's due at `now`, if anything; a timer that ran out comes first, and is then done with.
   * A break is due after `breakMinutes` of work, unless he's already calling about something
   * (`calling`). If he can't see work being done (`seesWork` false), he can't tell work from a
   * break, so it's due on the clock.
   */
  due(now: number, options: { breakMinutes: number; seesWork: boolean; calling: boolean }): Reminder | null {
    if (this.timerEnds !== null && now >= this.timerEnds) {
      this.timerEnds = null;
      return "timer";
    }
    const { breakMinutes, seesWork, calling } = options;
    const working = !seesWork || now - this.lastWork < BREAK_LENGTH;
    if (breakMinutes > 0 && !calling && working && now - this.workStarted >= breakMinutes * MINUTE) return "break";
    return null;
  }
}
