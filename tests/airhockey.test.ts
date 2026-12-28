import { describe, expect, test } from "vitest";
import {
  H,
  W,
  PLAY_L,
  PLAY_R,
  PLAY_T,
  PLAY_B,
  PUCK_R,
  PAD_R,
  WIN_SCORE,
  DIFFICULTIES,
  createWorld,
  serve,
  startMatch,
  setDifficulty,
  step,
  type AirHockeyWorld,
  type AirHockeyInput,
} from "../src/utils/airhockey";

const noInput: AirHockeyInput = { left: false, right: false, up: false, down: false };

function makePlaying(overrides: Partial<AirHockeyWorld> = {}): AirHockeyWorld {
  const world = createWorld({ diff: 1, best: 0 });
  world.phase = "playing";
  serve(world, false);
  Object.assign(world, overrides);
  return world;
}

describe("air hockey setup", () => {
  test("createWorld starts ready with player at the bottom and AI at the top", () => {
    const world = createWorld({ diff: 1, best: 0 });

    expect(world.phase).toBe("ready");
    expect(world.playerScore).toBe(0);
    expect(world.aiScore).toBe(0);
    expect(world.player.y).toBeGreaterThan(H / 2);
    expect(world.ai.y).toBeLessThan(H / 2);
    expect(world.puck.x).toBeCloseTo(W / 2);
    expect(world.puck.y).toBeCloseTo(H / 2);
    expect(world.best).toBe(0);
    expect(world.diff).toBe(1);
    expect(world.started).toBe(false);
  });

  test("serve sends the puck toward the requested side", () => {
    const world = createWorld({ diff: 1 });

    serve(world, true);
    expect(world.puck.vy).toBeGreaterThan(0);

    serve(world, false);
    expect(world.puck.vy).toBeLessThan(0);
  });

  test("startMatch resets to zero and serves toward the AI", () => {
    const world = createWorld({ diff: 1, best: 10 });
    world.playerScore = 4;
    world.aiScore = 3;

    startMatch(world);

    expect(world.phase).toBe("playing");
    expect(world.started).toBe(true);
    expect(world.playerScore).toBe(0);
    expect(world.aiScore).toBe(0);
    expect(world.puck.vy).toBeLessThan(0);
    expect(world.aiScore).toBe(0);
  });
});

describe("air hockey input", () => {
  test("keyboard left moves the player mallet left, clamped to the wall", () => {
    const world = makePlaying();
    world.player.x = PLAY_L + PAD_R + 2;

    step(world, 4, { left: true, right: false, up: false, down: false });

    expect(world.player.x).toBeGreaterThanOrEqual(PLAY_L + PAD_R);
  });

  test("keyboard right moves the player mallet right, clamped to the right wall", () => {
    const world = makePlaying();
    world.player.x = PLAY_R - PAD_R - 2;
    world.player.y = PLAY_B - PAD_R - 10;

    step(world, 4, { left: false, right: true, up: false, down: false });

    expect(world.player.x).toBeLessThanOrEqual(PLAY_R - PAD_R);
  });
});

describe("air hockey collisions", () => {
  test("bounces off the bottom wall outside the goal mouth", () => {
    const world = makePlaying();
    // far-left off-center puck path; mallets are kept away
    world.player.x = W / 2;
    world.player.y = PLAY_B - 10;
    world.ai.x = W / 2;
    world.ai.y = PLAY_T + 80;
    world.puck.x = PLAY_L + 30;
    world.puck.y = PLAY_B - PUCK_R - 2;
    world.puck.vx = 0;
    world.puck.vy = 5;

    const { events } = step(world, 1, noInput);

    expect(world.puck.vy).toBeLessThan(0);
    expect(events.some((event) => event.type === "wall")).toBe(true);
  });

  test("player mallet hit bounces the puck upward", () => {
    const world = makePlaying();
    world.player.x = W / 2;
    world.player.y = H / 2 + 100;
    world.puck.x = W / 2;
    world.puck.y = H / 2 + 88; // overlapping vertically, within PAD_R + PUCK_R
    world.puck.vx = 0;
    world.puck.vy = 4;

    const { events } = step(world, 1, noInput);

    expect(world.puck.vy).toBeLessThan(0);
    expect(events.some((event) => event.type === "paddle")).toBe(true);
  });
});

describe("air hockey goals", () => {
  test("top goal scores for the player and pauses the match", () => {
    const world = makePlaying();
    world.puck.x = W / 2; // centered in the mouth
    world.puck.y = PLAY_T + 2;
    world.puck.vx = 0;
    world.puck.vy = -5;

    const { events } = step(world, 1, noInput);

    expect(world.playerScore).toBe(1);
    expect(events.some((event) => event.type === "score")).toBe(true);
    expect(world.phase).toBe("paused");
  });

  test("bottom goal scores for the AI", () => {
    const world = makePlaying();
    world.player.x = PLAY_L + PAD_R; // keep mallet far from the puck path
    world.puck.x = W / 2;
    world.puck.y = PLAY_B - 2;
    world.puck.vx = 0;
    world.puck.vy = 5;

    const { events } = step(world, 1, noInput);

    expect(world.aiScore).toBe(1);
    expect(events.some((event) => event.type === "concede")).toBe(true);
  });

  test("reaching the win score ends the match with a win result", () => {
    const world = makePlaying();
    world.playerScore = WIN_SCORE - 1;
    world.puck.x = W / 2;
    world.puck.y = PLAY_T + 2;
    world.puck.vx = 0;
    world.puck.vy = -5;

    const { result } = step(world, 1, noInput);

    expect(world.playerScore).toBe(WIN_SCORE);
    expect(world.phase).toBe("over");
    expect(result).not.toBeNull();
    expect(result?.won).toBe(true);
    expect(result?.isRecord).toBe(true);
  });

  test("reaching the win score for AI ends the match with a loss", () => {
    const world = makePlaying();
    world.aiScore = WIN_SCORE - 1;
    world.player.x = PLAY_L + PAD_R;
    world.puck.x = W / 2;
    world.puck.y = PLAY_B - 2;
    world.puck.vx = 0;
    world.puck.vy = 5;

    const { result } = step(world, 1, noInput);

    expect(world.aiScore).toBe(WIN_SCORE);
    expect(world.phase).toBe("over");
    expect(result).not.toBeNull();
    expect(result?.won).toBe(false);
  });
});

describe("air hockey difficulty", () => {
  test("setDifficulty updates the world difficulty", () => {
    const world = createWorld({ diff: 1 });

    setDifficulty(world, 2);
    expect(world.diff).toBe(2);
  });

  test("setDifficulty rejects out-of-range values", () => {
    const world = createWorld({ diff: 1 });

    setDifficulty(world, 3 as never);
    expect(world.diff).toBe(1);
  });

  test("exposes three difficulties with labels", () => {
    expect(DIFFICULTIES).toHaveLength(3);
    expect(DIFFICULTIES.map((diff) => diff.label)).toEqual(["EASY", "MEDIUM", "HARD"]);
  });
});

describe("air hockey stepping", () => {
  test("ready phase leaves the puck and scores untouched", () => {
    const world = createWorld({ diff: 1 });
    const puckX = world.puck.x;
    const puckY = world.puck.y;

    const { events, result } = step(world, 2, noInput);

    expect(world.puck.x).toBe(puckX);
    expect(world.puck.y).toBe(puckY);
    expect(events).toHaveLength(0);
    expect(result).toBeNull();
  });

  test("gap between player and puck prevents false collisions", () => {
    const world = makePlaying();
    world.player.x = PLAY_L + PAD_R;
    world.player.y = PLAY_B - 20;
    world.ai.x = PLAY_L + PAD_R;
    world.ai.y = PLAY_T + 20;
    world.puck.x = W / 2;
    world.puck.y = H / 2;
    world.puck.vx = 0;
    world.puck.vy = 0;

    const { events } = step(world, 1, noInput);

    expect(events.some((event) => event.type === "paddle")).toBe(false);
  });
});
