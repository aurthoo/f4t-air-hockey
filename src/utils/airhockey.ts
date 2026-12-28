export const W = 480;
export const H = 640;
export const WALL = 10;
export const TOP_H = 54;
export const PLAY_L = WALL;
export const PLAY_R = W - WALL;
export const PLAY_T = TOP_H;
export const PLAY_B = H - 14;

export const PUCK_R = 13;
export const PAD_R = 31;
export const GOAL_HW = 89;
export const WIN_SCORE = 7;

export const MAX_SPEED = 15;
export const MIN_SPEED = 5;
export const SUBSTEPS = 6;
export const KEY_SPEED = 9;

const GOAL_FLASH_FRAMES = 26;
const GOAL_PAUSE_FRAMES = 66;

export interface Difficulty {
  label: string;
  aiSpeed: number;
  track: number;
  predict: number;
  err: number;
}

export const DIFFICULTIES: readonly Difficulty[] = [
  { label: "EASY", aiSpeed: 5.5, track: 0.42, predict: 0.1, err: 55 },
  { label: "MEDIUM", aiSpeed: 7.2, track: 0.7, predict: 0.35, err: 29 },
  { label: "HARD", aiSpeed: 9.4, track: 0.92, predict: 0.7, err: 12 },
] as const;

export type DifficultyId = 0 | 1 | 2;
export type AirHockeyPhase = "ready" | "playing" | "paused" | "over";

export interface Mallet {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
}

export interface Puck {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface AirHockeyWorld {
  phase: AirHockeyPhase;
  diff: DifficultyId;
  best: number;
  player: Mallet;
  ai: Mallet;
  puck: Puck;
  trail: TrailPoint[];
  playerScore: number;
  aiScore: number;
  flashT: number;
  flashWho: "player" | "ai" | null;
  pauseT: number;
  started: boolean;
  nextServeTowardPlayer: boolean;
}

export type AirHockeyEventType =
  | "paddle"
  | "wall"
  | "score"
  | "concede"
  | "win"
  | "lose";

export interface AirHockeyEvent {
  type: AirHockeyEventType;
}

export interface AirHockeyResult {
  playerScore: number;
  aiScore: number;
  won: boolean;
  isRecord: boolean;
  best: number;
}

export interface AirHockeyInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createWorld(
  opts: { diff?: DifficultyId; best?: number } = {},
): AirHockeyWorld {
  return {
    phase: "ready",
    diff: opts.diff ?? 1,
    best: opts.best ?? 0,
    player: {
      x: W / 2,
      y: PLAY_B - 80,
      px: W / 2,
      py: PLAY_B - 80,
      vx: 0,
      vy: 0,
    },
    ai: {
      x: W / 2,
      y: PLAY_T + 80,
      px: W / 2,
      py: PLAY_T + 80,
      vx: 0,
      vy: 0,
    },
    puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
    trail: [],
    playerScore: 0,
    aiScore: 0,
    flashT: 0,
    flashWho: null,
    pauseT: 0,
    started: false,
    nextServeTowardPlayer: true,
  };
}

export function serve(world: AirHockeyWorld, towardPlayer: boolean): void {
  world.puck.x = W / 2;
  world.puck.y = H / 2;
  world.puck.vx = (Math.random() - 0.5) * 2.2;
  world.puck.vy = towardPlayer ? 3.4 : -3.4;
  world.trail = [];
}

function resetPositions(world: AirHockeyWorld): void {
  const py = PLAY_B - 80;
  const ay = PLAY_T + 80;
  Object.assign(world.player, { x: W / 2, y: py, px: W / 2, py: py, vx: 0, vy: 0 });
  Object.assign(world.ai, { x: W / 2, y: ay, px: W / 2, py: ay, vx: 0, vy: 0 });
}

export function startMatch(world: AirHockeyWorld): void {
  world.playerScore = 0;
  world.aiScore = 0;
  world.started = true;
  world.flashT = 0;
  world.flashWho = null;
  world.pauseT = 0;
  world.nextServeTowardPlayer = Math.random() < 0.5;
  resetPositions(world);
  serve(world, world.nextServeTowardPlayer);
  world.phase = "playing";
}

export function setDifficulty(world: AirHockeyWorld, id: number): void {
  if (id >= 0 && id <= 2) world.diff = id as DifficultyId;
}

export function finalize(world: AirHockeyWorld): AirHockeyResult {
  const won = world.playerScore >= WIN_SCORE;
  const isRecord = world.playerScore > world.best;
  if (isRecord) world.best = world.playerScore;
  world.phase = "over";
  return {
    playerScore: world.playerScore,
    aiScore: world.aiScore,
    won,
    isRecord,
    best: world.best,
  };
}

function clampPaddles(world: AirHockeyWorld): void {
  world.player.x = clamp(world.player.x, PLAY_L + PAD_R, PLAY_R - PAD_R);
  world.player.y = clamp(world.player.y, H / 2 + PAD_R, PLAY_B - PAD_R);
  world.ai.x = clamp(world.ai.x, PLAY_L + PAD_R, PLAY_R - PAD_R);
  world.ai.y = clamp(world.ai.y, PLAY_T + PAD_R, H / 2 - PAD_R);
}

function updateMalletVelocity(world: AirHockeyWorld): void {
  for (const mallet of [world.player, world.ai]) {
    mallet.vx = clamp(mallet.x - mallet.px, -16, 16);
    mallet.vy = clamp(mallet.y - mallet.py, -16, 16);
    mallet.px = mallet.x;
    mallet.py = mallet.y;
  }
}

function applyPlayerInput(
  world: AirHockeyWorld,
  input: AirHockeyInput,
  dt: number,
): void {
  let vx = 0;
  let vy = 0;
  if (input.left) vx -= 1;
  if (input.right) vx += 1;
  if (input.up) vy -= 1;
  if (input.down) vy += 1;
  if (vx === 0 && vy === 0) return;
  world.player.x += vx * KEY_SPEED * dt;
  world.player.y += vy * KEY_SPEED * dt;
}

function aiTarget(world: AirHockeyWorld): { x: number; y: number } {
  const diff = DIFFICULTIES[world.diff];
  const { puck } = world;
  const half = PLAY_B - PLAY_T;

  if (puck.y < PLAY_T + half * 0.55 && puck.vy < 2.4) {
    // puck in AI half → approach from above (behind the puck) to shoot at the player
    const behind = puck.y - (PAD_R + PUCK_R) * 0.82;
    const behindClamped =
      behind < PLAY_T + PAD_R ? puck.y + (PAD_R + PUCK_R) * 0.82 : behind;
    return {
      x: clamp(puck.x + (Math.random() - 0.5) * diff.err, PLAY_L + PAD_R, PLAY_R - PAD_R),
      y: clamp(behindClamped, PLAY_T + PAD_R, H / 2 - PAD_R),
    };
  }

  // defend near the AI goal with a small random offset
  const predicted = puck.x + puck.vx * diff.predict * 26;
  return {
    x: clamp(
      W / 2 + (predicted - W / 2) * diff.track + (Math.random() - 0.5) * diff.err * 0.5,
      PLAY_L + PAD_R,
      PLAY_R - PAD_R,
    ),
    y: PLAY_T + 52,
  };
}

function updateAI(world: AirHockeyWorld, dt: number): void {
  const diff = DIFFICULTIES[world.diff];
  const target = aiTarget(world);
  const dx = target.x - world.ai.x;
  const dy = target.y - world.ai.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const stepDistance = diff.aiSpeed * dt;
  if (distance > stepDistance && distance > 0.001) {
    world.ai.x += (dx / distance) * stepDistance;
    world.ai.y += (dy / distance) * stepDistance;
  } else {
    world.ai.x = target.x;
    world.ai.y = target.y;
  }
}

function collidePaddle(
  world: AirHockeyWorld,
  mallet: Mallet,
  attackUp: boolean,
  events: AirHockeyEvent[],
): void {
  const dx = world.puck.x - mallet.x;
  const dy = world.puck.y - mallet.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = PUCK_R + PAD_R;
  if (distance >= minDistance) return;

  let nx: number;
  let ny: number;
  if (distance < 0.001) {
    nx = 0;
    ny = attackUp ? -1 : 1;
  } else {
    nx = dx / distance;
    ny = dy / distance;
  }

  world.puck.x = mallet.x + nx * minDistance;
  world.puck.y = mallet.y + ny * minDistance;

  // reflect the puck relative to the mallet motion, then transfer mallet velocity
  const rel =
    (world.puck.vx - mallet.vx) * nx + (world.puck.vy - mallet.vy) * ny;
  if (rel < 0) {
    world.puck.vx -= 2 * rel * nx;
    world.puck.vy -= 2 * rel * ny;
  }
  world.puck.vx += mallet.vx * 0.9;
  world.puck.vy += mallet.vy * 0.9;

  // always keep a vertical component pointing away from the mallet
  if (Math.abs(world.puck.vy) < 0.9) {
    world.puck.vy = (attackUp ? -1 : 1) * 0.9;
  }

  const speed = Math.hypot(world.puck.vx, world.puck.vy);
  if (speed > MAX_SPEED) {
    world.puck.vx *= MAX_SPEED / speed;
    world.puck.vy *= MAX_SPEED / speed;
  } else if (speed > 0.01 && speed < MIN_SPEED) {
    world.puck.vx *= MIN_SPEED / speed;
    world.puck.vy *= MIN_SPEED / speed;
  }

  events.push({ type: "paddle" });
}

function goalFor(
  world: AirHockeyWorld,
  who: "player" | "ai",
  events: AirHockeyEvent[],
): AirHockeyResult | null {
  const playerScored = who === "player";
  if (playerScored) world.playerScore += 1;
  else world.aiScore += 1;

  world.flashT = GOAL_FLASH_FRAMES;
  world.flashWho = who;
  events.push({ type: playerScored ? "score" : "concede" });

  if (world.playerScore >= WIN_SCORE || world.aiScore >= WIN_SCORE) {
    const result = finalize(world);
    events.push({ type: result.won ? "win" : "lose" });
    return result;
  }

  world.pauseT = GOAL_PAUSE_FRAMES;
  world.phase = "paused";
  // serve toward the team that just conceded — the attacker's side gets the puck
  world.nextServeTowardPlayer = !playerScored;
  return null;
}

function collideWalls(
  world: AirHockeyWorld,
  events: AirHockeyEvent[],
): AirHockeyResult | null {
  const puck = world.puck;

  if (puck.y - PUCK_R < PLAY_T) {
    if (Math.abs(puck.x - W / 2) < GOAL_HW) {
      return goalFor(world, "player", events);
    }
    puck.y = PLAY_T + PUCK_R;
    puck.vy = Math.abs(puck.vy);
    events.push({ type: "wall" });
  }

  if (puck.y + PUCK_R > PLAY_B) {
    if (Math.abs(puck.x - W / 2) < GOAL_HW) {
      return goalFor(world, "ai", events);
    }
    puck.y = PLAY_B - PUCK_R;
    puck.vy = -Math.abs(puck.vy);
    events.push({ type: "wall" });
  }

  if (puck.x - PUCK_R < PLAY_L) {
    puck.x = PLAY_L + PUCK_R;
    puck.vx = Math.abs(puck.vx);
    events.push({ type: "wall" });
  }

  if (puck.x + PUCK_R > PLAY_R) {
    puck.x = PLAY_R - PUCK_R;
    puck.vx = -Math.abs(puck.vx);
    events.push({ type: "wall" });
  }

  return null;
}

function movePuck(
  world: AirHockeyWorld,
  dt: number,
  events: AirHockeyEvent[],
): AirHockeyResult | null {
  const sx = (world.puck.vx * dt) / SUBSTEPS;
  const sy = (world.puck.vy * dt) / SUBSTEPS;

  for (let i = 0; i < SUBSTEPS; i++) {
    world.puck.x += sx;
    world.puck.y += sy;

    const goal = collideWalls(world, events);
    if (goal !== null || world.phase !== "playing") {
      return goal;
    }

    collidePaddle(world, world.player, true, events);
    collidePaddle(world, world.ai, false, events);
  }

  return null;
}

export function step(
  world: AirHockeyWorld,
  dt: number,
  input: AirHockeyInput,
): { events: AirHockeyEvent[]; result: AirHockeyResult | null } {
  const events: AirHockeyEvent[] = [];

  if (world.flashT > 0) world.flashT = Math.max(0, world.flashT - dt);

  if (world.phase === "ready" || world.phase === "over") {
    return { events, result: null };
  }

  if (world.phase === "paused") {
    updateMalletVelocity(world);
    world.pauseT -= dt;
    if (world.pauseT <= 0) {
      resetPositions(world);
      serve(world, world.nextServeTowardPlayer);
      world.phase = "playing";
    }
    return { events, result: null };
  }

  applyPlayerInput(world, input, dt);
  updateAI(world, dt);
  clampPaddles(world);
  updateMalletVelocity(world);

  const result = movePuck(world, dt, events);
  if (world.phase === "playing") {
    world.trail.push({ x: world.puck.x, y: world.puck.y });
    if (world.trail.length > 12) world.trail.shift();
  }

  return { events, result };
}

