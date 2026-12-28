import { useCallback, useEffect, useRef, useState } from "react";
import {
  W,
  H,
  PLAY_L,
  PLAY_R,
  PLAY_T,
  PLAY_B,
  PUCK_R,
  PAD_R,
  GOAL_HW,
  WIN_SCORE,
  DIFFICULTIES,
  createWorld,
  startMatch,
  setDifficulty,
  step,
  type AirHockeyWorld,
  type AirHockeyEvent,
  type AirHockeyResult,
  type AirHockeyInput,
  type DifficultyId,
} from "../utils/airhockey";
import { useGameStore } from "../store/gameStore";

const BG_TOP = "#0d1226";
const BG_MID = "#16244a";
const TABLE_TOP = "#0e1a38";
const TABLE_BOTTOM = "#12234d";

const GOAL_FLASH_FRAMES = 26;

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawAirHockey(
  ctx: CanvasRenderingContext2D,
  world: AirHockeyWorld,
): void {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, BG_TOP);
  bg.addColorStop(0.55, BG_MID);
  bg.addColorStop(1, "#1d2a55");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 30; i++) {
    const x = (i * 137) % W;
    const y = (i * 89 + 30) % H;
    ctx.fillStyle = "rgba(255,255,255,.06)";
    ctx.fillRect(x, y, 2, 2);
  }

  // table surface
  const table = ctx.createLinearGradient(0, PLAY_T, 0, PLAY_B);
  table.addColorStop(0, TABLE_TOP);
  table.addColorStop(1, TABLE_BOTTOM);
  ctx.fillStyle = table;
  roundedRect(ctx, PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,150,255,.55)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // center line and circle
  const midY = H / 2;
  ctx.setLineDash([9, 9]);
  ctx.strokeStyle = "rgba(140,190,255,.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PLAY_L + 8, midY);
  ctx.lineTo(PLAY_R - 8, midY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(W / 2, midY, 70, 0, Math.PI * 2);
  ctx.stroke();

  // goal mouths
  const drawGoal = (top: boolean) => {
    const color = top ? "#ff4d6d" : "#35d0ff";

    // soft mouth glow
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color;
    roundedRect(
      ctx,
      W / 2 - GOAL_HW,
      top ? PLAY_T - 20 : PLAY_B - 24,
      GOAL_HW * 2,
      44,
      10,
    );
    ctx.fill();
    ctx.restore();

    // colored goal bar along the end line
    const barY = top ? PLAY_T - 2 : PLAY_B - 5;
    ctx.fillStyle = color;
    roundedRect(ctx, W / 2 - GOAL_HW, barY, GOAL_HW * 2, 7, 3.5);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,.55)";
    roundedRect(ctx, W / 2 - GOAL_HW + 6, barY + 2, GOAL_HW * 2 - 12, 3, 1.5);
    ctx.fill();
  };
  drawGoal(true);
  drawGoal(false);

  // scoreboard
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = "#35d0ff";
  ctx.fillText(String(world.playerScore), W / 2 - 56, 28);
  ctx.fillStyle = "#ff4d6d";
  ctx.fillText(String(world.aiScore), W / 2 + 56, 28);
  ctx.fillStyle = "rgba(255,255,255,.45)";
  ctx.font = '800 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText("—", W / 2, 28);
  ctx.font = '700 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = "rgba(255,255,255,.4)";
  ctx.fillText(`TO ${WIN_SCORE}`, W / 2, 46);

  // scoring flash
  if (world.flashT > 0) {
    ctx.globalAlpha = Math.max(0, world.flashT / GOAL_FLASH_FRAMES) * 0.5;
    ctx.fillStyle = world.flashWho === "player" ? "#35d0ff" : "#ff4d6d";
    ctx.fillRect(PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T);
    ctx.globalAlpha = 1;
  }

  // puck trail
  for (let i = 0; i < world.trail.length; i++) {
    const point = world.trail[i];
    const ratio = i / Math.max(1, world.trail.length);
    ctx.globalAlpha = ratio * 0.28;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(point.x, point.y, PUCK_R * (0.35 + ratio * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // mallets
  const drawMallet = (
    mallet: AirHockeyWorld["player"],
    main: string,
    highlight: string,
  ) => {
    ctx.save();
    ctx.shadowColor = main;
    ctx.shadowBlur = 14;
    const gradient = ctx.createRadialGradient(
      mallet.x - 6,
      mallet.y - 6,
      4,
      mallet.x,
      mallet.y,
      PAD_R,
    );
    gradient.addColorStop(0, highlight);
    gradient.addColorStop(1, main);
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(mallet.x, mallet.y, PAD_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mallet.x, mallet.y, PAD_R - 3, 0, Math.PI * 2);
    ctx.stroke();
  };
  drawMallet(world.ai, "#ff4d6d", "#ffb3c1");
  drawMallet(world.player, "#35d0ff", "#b3ecff");

  // puck
  ctx.save();
  ctx.shadowColor = "#fff";
  ctx.shadowBlur = 10;
  ctx.fillStyle = "#f2f6ff";
  ctx.beginPath();
  ctx.arc(world.puck.x, world.puck.y, PUCK_R + 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "#131a2e";
  ctx.beginPath();
  ctx.arc(world.puck.x, world.puck.y, PUCK_R * 0.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,.75)";
  ctx.beginPath();
  ctx.arc(world.puck.x - 2.6, world.puck.y - 2.6, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // serve hint
  if (world.phase === "ready") {
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.font = "600 13px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      "CLICK, PRESS SPACE OR TAP START",
      W / 2,
      H - 38,
    );
  }
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<AirHockeyWorld | null>(null);
  const keysRef = useRef<AirHockeyInput>({
    left: false,
    right: false,
    up: false,
    down: false,
  });
  const bestRef = useRef(0);
  const mutedRef = useRef(false);
  const audioRef = useRef<AudioContext | null>(null);

  const best = useGameStore((state) => state.best);
  const muted = useGameStore((state) => state.muted);
  const difficulty = useGameStore((state) => state.difficulty);
  const setBest = useGameStore((state) => state.setBest);
  const toggleMuted = useGameStore((state) => state.toggleMuted);
  const setDifficultyStore = useGameStore((state) => state.setDifficulty);

  const [phase, setPhase] = useState<AirHockeyWorld["phase"]>("ready");
  const [playerScore, setPlayerScore] = useState(0);
  const [aiScore, setAiScore] = useState(0);
  const [final, setFinal] = useState<AirHockeyResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    bestRef.current = best;
  }, [best]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const beep = useCallback(
    (
      freq: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.12,
    ) => {
      if (mutedRef.current) return;
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;

        audioRef.current ??= new AudioCtor();
        const audio = audioRef.current;
        if (audio.state === "suspended") void audio.resume();

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = freq;
        gain.gain.setValueAtTime(volume, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          audio.currentTime + duration,
        );
        oscillator.connect(gain).connect(audio.destination);
        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
      } catch {
        // Audio is optional; game play continues without it.
      }
    },
    [],
  );

  const playEvent = useCallback(
    (event: AirHockeyEvent) => {
      switch (event.type) {
        case "paddle":
          beep(420, 0.05, "square", 0.07);
          break;
        case "wall":
          beep(240, 0.035, "sine", 0.045);
          break;
        case "score":
          [660, 880].forEach((freq, index) => {
            window.setTimeout(() => beep(freq, 0.14, "triangle", 0.09), index * 90);
          });
          break;
        case "concede":
          beep(200, 0.2, "sawtooth", 0.1);
          break;
        case "win":
          [523, 659, 784, 1046].forEach((freq, index) => {
            window.setTimeout(() => beep(freq, 0.18, "triangle", 0.09), index * 100);
          });
          break;
        case "lose":
          [420, 330, 250].forEach((freq, index) => {
            window.setTimeout(() => beep(freq, 0.22, "sawtooth", 0.1), index * 140);
          });
          break;
      }
    },
    [beep],
  );

  const sync = useCallback((world: AirHockeyWorld) => {
    setPlayerScore((previous) =>
      previous === world.playerScore ? previous : world.playerScore,
    );
    setAiScore((previous) =>
      previous === world.aiScore ? previous : world.aiScore,
    );
    setPhase((previous) => (previous === world.phase ? previous : world.phase));
  }, []);

  const startGame = useCallback(() => {
    const world = worldRef.current;
    if (world) {
      startMatch(world);
    } else {
      const fresh = createWorld({
        diff: useGameStore.getState().difficulty,
        best: bestRef.current,
      });
      worldRef.current = fresh;
      startMatch(fresh);
    }
    setFinal(null);
    setCopied(false);
    setPhase("playing");
  }, []);

  const shareScore = useCallback(async () => {
    const world = worldRef.current;
    if (!world) return;

    const text = `Air Hockey — ${world.playerScore}:${world.aiScore}\n${window.location.href}`;

    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    };

    const fallback = () => {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        // Clipboard unavailable; leave the score on screen.
      }
      document.body.removeChild(area);
    };

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done();
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const fit = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    if (!worldRef.current) {
      worldRef.current = createWorld({
        diff: useGameStore.getState().difficulty,
        best: bestRef.current,
      });
    }

    let last = performance.now();
    let raf = 0;

    const loop = (time: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min((time - last) / 16.666, 2.5);
      last = time;

      const world = worldRef.current;
      if (!world) return;

      try {
        const { events, result } = step(world, dt, keysRef.current);
        for (const event of events) playEvent(event);
        drawAirHockey(context, world);

        if (result) {
          setFinal(result);
          if (result.isRecord) setBest(result.best);
        }

        sync(world);
      } catch (error) {
        console.error(error);
      }
    };

    raf = requestAnimationFrame(loop);

    const onVisibility = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [playEvent, setBest, sync]);

  const pointerPosition = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: W / 2, y: H / 2 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  const movePlayerTo = (world: AirHockeyWorld, x: number, y: number) => {
    const column = Math.max(PLAY_L + PAD_R, Math.min(PLAY_R - PAD_R, x));
    const row = Math.max(H / 2 + PAD_R, Math.min(PLAY_B - PAD_R, y));
    world.player.x = column;
    world.player.y = row;
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const world = worldRef.current;
    if (!world) return;
    if (world.phase !== "playing" && world.phase !== "paused") return;
    const point = pointerPosition(event.clientX, event.clientY);
    movePlayerTo(world, point.x, point.y);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;

    const world = worldRef.current;
    if (!world) return;

    if (world.phase === "ready") {
      startGame();
      return;
    }
    if (world.phase !== "playing" && world.phase !== "paused") return;

    const point = pointerPosition(event.clientX, event.clientY);
    movePlayerTo(world, point.x, point.y);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const code = event.code;
      if (code === "ArrowLeft" || code === "KeyA") {
        keysRef.current.left = true;
        event.preventDefault();
      } else if (code === "ArrowRight" || code === "KeyD") {
        keysRef.current.right = true;
        event.preventDefault();
      } else if (code === "ArrowUp" || code === "KeyW") {
        keysRef.current.up = true;
        event.preventDefault();
      } else if (code === "ArrowDown" || code === "KeyS") {
        keysRef.current.down = true;
        event.preventDefault();
      } else if (code === "Space" || code === "Enter") {
        event.preventDefault();
        const world = worldRef.current;
        if (!world) return;
        if (world.phase === "ready" || world.phase === "over") startGame();
      } else if (code === "KeyR") {
        startGame();
      } else if (code === "Digit1" || code === "Digit2" || code === "Digit3") {
        const index = Number(code.replace("Digit", "")) - 1;
        if (index >= 0 && index <= 2) {
          setDifficultyStore(index as DifficultyId);
          if (worldRef.current) setDifficulty(worldRef.current, index);
        }
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const code = event.code;
      if (code === "ArrowLeft" || code === "KeyA") keysRef.current.left = false;
      if (code === "ArrowRight" || code === "KeyD") keysRef.current.right = false;
      if (code === "ArrowUp" || code === "KeyW") keysRef.current.up = false;
      if (code === "ArrowDown" || code === "KeyS") keysRef.current.down = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [startGame, setDifficultyStore]);

  const selectDifficulty = (id: DifficultyId) => {
    setDifficultyStore(id);
    const world = worldRef.current;
    if (world) setDifficulty(world, id);
  };

  return (
    <div
      className="wrap"
      id="wrap"
      ref={wrapRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
    >
      <canvas ref={canvasRef} width={W} height={H} />

      <div className="hud">
        <div className="hud-item">
          <small>YOU</small>
          <span>{playerScore}</span>
        </div>
        <div className="hud-item accent">
          <small>FIRST TO {WIN_SCORE}</small>
          <span>🏒</span>
        </div>
        <div className="hud-item">
          <small>AI</small>
          <span>{aiScore}</span>
        </div>
      </div>

      <button
        id="mute-btn"
        type="button"
        title="Toggle sound"
        onClick={(event) => {
          event.currentTarget.blur();
          toggleMuted();
        }}
      >
        {muted ? "🔇" : "🔊"}
      </button>

      {phase === "ready" && (
        <div className="overlay">
          <div className="icon-big">🏒</div>
          <div className="title">
            <span>AIR HOCKEY</span>
            <span className="sub">TOP-DOWN TABLE HOCKEY</span>
          </div>
          <div className="tip">
            Drag your mallet with <b>mouse</b> / <b>touch</b> / <b>arrow keys</b>
            <br />
            Hit the puck with a <b>moving mallet</b> — first to <b>{WIN_SCORE} goals</b> wins
          </div>
          <div className="diffs" role="radiogroup" aria-label="Difficulty">
            {DIFFICULTIES.map((option, index) => (
              <button
                key={option.label}
                className={index === difficulty ? "diff-btn active" : "diff-btn"}
                type="button"
                aria-pressed={index === difficulty}
                onClick={(event) => {
                  event.currentTarget.blur();
                  selectDifficulty(index as DifficultyId);
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="best">
            {best > 0
              ? `Best: ${best} ${best === 1 ? "goal" : "goals"}`
              : "First time!"}
          </div>
          <div className="btn-row">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                startGame();
              }}
            >
              START
            </button>
          </div>
        </div>
      )}

      {phase === "over" && final && (
        <div className="overlay">
          <div className="medal">{final.won ? "👑" : "🤖"}</div>
          <div className="title" style={{ fontSize: "clamp(20px, 6.4cqi, 32px)" }}>
            <span>{final.won ? "YOU WIN!" : "AI WINS"}</span>
          </div>
          <div className="score-final">
            {final.playerScore} : {final.aiScore}
            <small>FINAL SCORE</small>
          </div>
          {final.isRecord && <div className="new-record">🏆 NEW RECORD!</div>}
          <div className="best">
            Best: {final.best} {final.best === 1 ? "goal" : "goals"}
          </div>
          <div className="btn-row">
            <button
              className="btn-primary"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                startGame();
              }}
            >
              PLAY AGAIN
            </button>
            <button
              className="btn-ghost"
              type="button"
              onClick={(event) => {
                event.currentTarget.blur();
                void shareScore();
              }}
            >
              {copied ? "Copied!" : "SHARE SCORE"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
