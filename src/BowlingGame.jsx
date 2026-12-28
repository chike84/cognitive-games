import { useState, useEffect, useRef } from "react";
import { postToAirtable, speakText, detectPlatform } from "./shared.jsx";
import { useTheme, ThemeButton, GameBar, GameHome, Feedback, Stars } from "./ui.jsx";
import "./bowling.css";

// ── LANE / PHYSICS CONSTANTS ──────────────────────────────────────────────────
const LANE_W = 60, LANE_LEN = 220;
// Pins, ball and rack are all enlarged by the same factor, so they are easy to see and still behave alike.
const SIZE = 1.7;
const BALL_R = 4.2 * SIZE, PIN_R = 2.4 * SIZE;
const FOUL_Y = LANE_LEN - 16;
const HEAD_PIN_Y = 62, ROW_SPACING = 8.6 * SIZE, PIN_SPACING = 5.6 * SIZE;
const MAX_SHOT_SPEED = 210;
const AIM_STEP = 0.8, MAX_AIM_STEPS = 10; // the Left / Right buttons turn the aim this many degrees at a time
const FULL_PULL = 110, MIN_PULL_TO_FIRE = 14; // drag distances in screen pixels
const FRICTION = 34, MIN_SPEED = 2.5;
const PIN_FRICTION = 260 / SIZE;
const REST_PIN = 0.4; // tuned so strikes are about as hard as with the original smaller pins
const KNOCKDOWN_DIST = PIN_R * 2.1;
const BALL_START = { x: LANE_W / 2, y: FOUL_Y };

// Standard 10-pin triangle slots — numbered 1 (head pin, nearest bowler) through 10 (back row).
function pinSlots() {
  const rows = [
    { n: 1, y: HEAD_PIN_Y },
    { n: 2, y: HEAD_PIN_Y - ROW_SPACING },
    { n: 3, y: HEAD_PIN_Y - ROW_SPACING * 2 },
    { n: 4, y: HEAD_PIN_Y - ROW_SPACING * 3 },
  ];
  const nums = [[1], [2, 3], [4, 5, 6], [7, 8, 9, 10]];
  const slots = [];
  rows.forEach((row, ri) => {
    const count = row.n;
    for (let i = 0; i < count; i++) {
      slots.push({ num: nums[ri][i], x: LANE_W / 2 + (i - (count - 1) / 2) * PIN_SPACING, y: row.y });
    }
  });
  return slots;
}
const PIN_SLOTS = pinSlots();

function freshPins() {
  return PIN_SLOTS.map(s => ({ id: `p${s.num}`, num: s.num, ox: s.x, oy: s.y, x: s.x, y: s.y, vx: 0, vy: 0, down: false }));
}
function makeBall() { return { x: BALL_START.x, y: BALL_START.y, vx: 0, vy: 0, inGutter: false, atRest: true }; }

// ── FRAME STATE MACHINE ───────────────────────────────────────────────────────
function needsFreshRack(frameRolls) {
  if (frameRolls.length === 0) return true;
  const sum = frameRolls.reduce((a, b) => a + b, 0);
  return sum % 10 === 0;
}
function isFrameOver(frameIdx, frameRolls) {
  const sum = frameRolls.reduce((a, b) => a + b, 0);
  if (frameIdx < 9) {
    if (frameRolls.length === 1 && frameRolls[0] === 10) return true;
    return frameRolls.length >= 2;
  }
  if (frameRolls.length === 2 && sum < 10) return true;
  return frameRolls.length >= 3;
}
function computeScores(frames) {
  const rolls = frames.flat();
  let rollIdx = 0, cumulative = 0;
  const out = [];
  for (let f = 0; f < 10; f++) {
    const fr = frames[f];
    if (!fr || fr.length === 0) { out.push(null); continue; }
    if (f === 9) {
      if (!isFrameOver(9, fr)) { out.push(null); continue; }
      const frameScore = fr.reduce((a, b) => a + b, 0);
      cumulative += frameScore;
      out.push({ frameScore, cumulative });
      continue;
    }
    if (fr[0] === 10) {
      if (rolls.length < rollIdx + 3) { out.push(null); continue; }
      const frameScore = 10 + rolls[rollIdx + 1] + rolls[rollIdx + 2];
      cumulative += frameScore; out.push({ frameScore, cumulative }); rollIdx += 1;
    } else if (fr.length >= 2 && fr[0] + fr[1] === 10) {
      if (rolls.length < rollIdx + 3) { out.push(null); continue; }
      const frameScore = 10 + rolls[rollIdx + 2];
      cumulative += frameScore; out.push({ frameScore, cumulative }); rollIdx += 2;
    } else if (fr.length >= 2) {
      const frameScore = fr[0] + fr[1];
      cumulative += frameScore; out.push({ frameScore, cumulative }); rollIdx += 2;
    } else {
      out.push(null);
    }
  }
  return out;
}
// Is the next ball the first at its set of pins? (After a gutter ball it isn't, though all ten still stand.)
function isFirstBall(rolls) {
  let balls = 0, down = 0;
  for (const roll of rolls) {
    balls += 1; down += roll;
    if (down === 10 || balls === 2) { balls = 0; down = 0; }
  }
  return balls === 0;
}
const rollSymbol = (roll, frameRolls, rollInFrame) => {
  const before = frameRolls.slice(0, rollInFrame);
  if (isFirstBall(before)) return roll === 10 ? "X" : roll === 0 ? "—" : String(roll);
  if (roll > 0 && (before.reduce((a, b) => a + b, 0) + roll) % 10 === 0) return "/";
  return roll === 0 ? "—" : String(roll);
};

const starsFor = score => score >= 120 ? 3 : score >= 70 ? 2 : 1;

const BOWL_TTS = `Welcome to Bowling. An arrow shows where the ball is heading. Tap the Left and Right buttons to turn the arrow, then tap Roll. If you'd rather throw the ball yourself, drag your finger on the lane, pull back from the ball, and let go — the further you pull back, the harder you'll throw. Knock down as many of the ten pins as you can. You get two rolls per frame, unless you strike all ten pins on your first roll. Ten frames make a full game, and the tenth frame gives you bonus rolls if you strike or spare. No clock, no penalty for a gutter ball — take all the time you need. Tap Start Game when you're ready.`;
const BOWL_BYE = `Great game — that's all ten frames. Reading the lane and lining up each roll takes real focus and patience. Come back whenever you'd like another game.`;

// ── PROJECTION (standing at the foul line, looking down the lane) ─────────────
// A true perspective, so straight lines on the lane stay straight on screen.
const DEPTH = 0.0036;
function getProjection(w, h) {
  const unit = Math.min(w, h * 1.05) * 0.92 / LANE_W;
  const far = 1 / (1 + LANE_LEN * DEPTH), backY = h * 0.3, frontY = h * 0.97;
  const horizon = (backY - frontY * far) / (1 - far);
  const scaleAt = y => 1 / (1 + (LANE_LEN - y) * DEPTH);
  const tableToScreen = (x, y) => {
    const s = scaleAt(y);
    return { x: w / 2 + (x - LANE_W / 2) * unit * s, y: horizon + (frontY - horizon) * s, k: unit * s };
  };
  const screenToTable = (sx, sy) => {
    const s = (sy - horizon) / (frontY - horizon);
    return { x: LANE_W / 2 + (sx - w / 2) / (unit * s), y: LANE_LEN - (1 / s - 1) / DEPTH };
  };
  return { tableToScreen, screenToTable, backY };
}

// ── PHYSICS STEP ──────────────────────────────────────────────────────────────
function stepPhysics(ball, pins, dt) {
  const events = [];
  if (!ball.atRest) {
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    if (ball.x < 0 || ball.x > LANE_W) ball.inGutter = true;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0) {
      const drop = Math.min(speed, FRICTION * dt);
      const scale = (speed - drop) / speed;
      ball.vx *= scale; ball.vy *= scale;
    }
    if (ball.y <= 6 || (Math.hypot(ball.vx, ball.vy) < MIN_SPEED)) { ball.vx = 0; ball.vy = 0; ball.atRest = true; }
  }
  const live = pins.filter(p => !p.down);
  for (const p of live) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 0) {
      const drop = Math.min(speed, PIN_FRICTION * dt);
      const scale = (speed - drop) / speed;
      p.vx *= scale; p.vy *= scale;
      if (speed - drop <= 0.01) { p.vx = 0; p.vy = 0; }
    }
  }
  if (!ball.inGutter && !ball.atRest) {
    for (const p of live) {
      const dx = p.x - ball.x, dy = p.y - ball.y, dist = Math.hypot(dx, dy), minD = BALL_R + PIN_R;
      if (dist > 0 && dist < minD) {
        const nx = dx / dist, ny = dy / dist, overlap = minD - dist;
        p.x += nx * overlap; p.y += ny * overlap;
        const relVel = (p.vx - ball.vx) * nx + (p.vy - ball.vy) * ny;
        if (relVel < 0) {
          const impulse = -(1 + REST_PIN) * relVel * 0.5;
          p.vx += impulse * nx * 1.4; p.vy += impulse * ny * 1.4;
          ball.vx -= impulse * nx * 0.15; ball.vy -= impulse * ny * 0.15;
          events.push({ type: "pin", num: p.num });
        }
      }
    }
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), minD = PIN_R * 2;
      if (dist > 0 && dist < minD) {
        const nx = dx / dist, ny = dy / dist, overlap = minD - dist;
        a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; b.x += nx * overlap / 2; b.y += ny * overlap / 2;
        const relVel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (relVel < 0) {
          const impulse = -(1 + REST_PIN) * relVel * 0.5;
          a.vx -= impulse * nx; a.vy -= impulse * ny; b.vx += impulse * nx; b.vy += impulse * ny;
        }
      }
    }
  }
  return events;
}
function isSettled(ball, pins) {
  if (!ball.atRest) return false;
  return pins.filter(p => !p.down).every(p => Math.hypot(p.vx, p.vy) < 0.05);
}

// ── AUDIO (lightweight synthesis, no external samples) ────────────────────────
let audioCtx = null;
function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
function createNoiseBuffer(ctx, duration) {
  const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
function noiseBurst(dur, { filterType = "bandpass", freq = 1200, q = 0.8, peak = 0.2 } = {}) {
  try {
    const ctx = getCtx(), t0 = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = createNoiseBuffer(ctx, dur);
    const filt = ctx.createBiquadFilter(); filt.type = filterType; filt.frequency.value = freq; filt.Q.value = q;
    const gain = ctx.createGain(); gain.gain.setValueAtTime(peak, t0); gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filt).connect(gain); gain.connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur + 0.01);
  } catch (e) { /* audio unavailable — game remains playable via visuals/TTS */ }
}
function tone(freq, { duration = 0.15, type = "sine", peak = 0.25, glideTo = null } = {}) {
  try {
    const ctx = getCtx(), t0 = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(glideTo, 1), t0 + duration);
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(t0 + duration + 0.02);
  } catch (e) { /* ignore */ }
}
function playRelease(power) { noiseBurst(0.09, { filterType: "lowpass", freq: 500 + power * 400, q: 0.6, peak: 0.12 + power * 0.1 }); }
function playPinHit() { noiseBurst(0.07, { filterType: "bandpass", freq: 1400 + Math.random() * 800, q: 1.1, peak: 0.22 }); tone(600 + Math.random() * 300, { duration: 0.05, type: "triangle", peak: 0.08 }); }
function playStrike() { tone(660, { duration: 0.3, type: "sine", peak: 0.28, glideTo: 990 }); noiseBurst(0.4, { filterType: "bandpass", freq: 1000, q: 0.5, peak: 0.14 }); }
function playGutter() { tone(120, { duration: 0.4, type: "sawtooth", peak: 0.1, glideTo: 60 }); }

// ── CANVAS DRAWING ────────────────────────────────────────────────────────────
const INK = "#1f2a37", CREAM = "#fffdf6", BRICK = "#a63d2a", NAVY = "#1d4e66", SHADOW = "rgba(70,38,16,.45)";
// One pin, 98 tall and 44 wide, standing on (0,0).
const PIN_SHAPE = "M0-98c12 0 15 11 12 22-2 9 10 22 10 44 0 16-7 26-10 32h-24c-3-6-10-16-10-32 0-22 12-35 10-44C-15-87-12-98 0-98z";
let pinPath = null;
function drawPin(ctx, sp, pin) {
  pinPath ||= new Path2D(PIN_SHAPE);
  const moved = Math.hypot(pin.x - pin.ox, pin.y - pin.oy) / KNOCKDOWN_DIST;
  const tip = Math.max(0, Math.min(1, (moved - 0.4) / 0.6)) * 1.5 * (pin.x < pin.ox ? -1 : 1);
  const k = PIN_R * 2 * sp.k / 44;
  ctx.save();
  ctx.translate(sp.x, sp.y); ctx.scale(k, k);
  if (!tip) { ctx.fillStyle = SHADOW; ctx.beginPath(); ctx.ellipse(0, 0, 18, 5, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.rotate(tip);
  ctx.fillStyle = CREAM; ctx.fill(pinPath);
  ctx.strokeStyle = BRICK; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-11, -74); ctx.lineTo(11, -74); ctx.moveTo(-11, -64); ctx.lineTo(11, -64); ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(4.5, 2 / k); ctx.lineJoin = "round"; ctx.stroke(pinPath);
  ctx.restore();
}
function drawBall(ctx, sp, inGutter) {
  const r = BALL_R * sp.k, y = sp.y - r + (inGutter ? r * 0.5 : 0);
  const dot = (x, yy, rad) => { ctx.beginPath(); ctx.arc(sp.x + x * r, y + yy * r, rad * r, 0, Math.PI * 2); ctx.fill(); };
  ctx.fillStyle = SHADOW; ctx.beginPath(); ctx.ellipse(sp.x, y + r, r, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = NAVY; dot(0, 0, 1);
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2.5, r * 0.13); ctx.beginPath(); ctx.arc(sp.x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "#8fc3d9"; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(sp.x, y, r * 0.66, Math.PI * 1.05, Math.PI * 1.4); ctx.stroke();
  ctx.fillStyle = INK; dot(0.1, -0.45, 0.13); dot(0.46, -0.4, 0.13); dot(0.28, -0.08, 0.13);
}

// ── SCOREBOARD ────────────────────────────────────────────────────────────────
function Scoreboard({ frames, scores, currentFrame }) {
  return (
    <ol className="bw-frames" aria-label="Scorecard">
      {frames.map((fr, i) => (
        <li key={i} aria-current={i === currentFrame ? "step" : undefined}>
          <b>{i + 1}</b>
          <span>{fr.map((roll, ri) => rollSymbol(roll, fr, ri)).join(" ")}</span>
          <strong>{scores[i] ? scores[i].cumulative : ""}</strong>
        </li>
      ))}
    </ol>
  );
}

// ── COMPONENT ─────────────────────────────────────────────────────────────────
export default function BowlingGame({ onBack }) {
  const [screen, setScreen] = useState("home");
  const [frames, setFrames] = useState(() => Array.from({ length: 10 }, () => []));
  const [currentFrame, setCurrentFrame] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [rolling, setRolling] = useState(false);
  const [sign, setSign] = useState(null); // big Strike! / Spare! sign on the lane
  const [theme, toggleTheme] = useTheme();

  const canvasRef = useRef(null);
  const ballRef = useRef(makeBall());
  const pinsRef = useRef(freshPins());
  const aimRef = useRef({ active: false, pointerId: null });
  const aimStateRef = useRef(null);
  const aimStepRef = useRef(0); // Left / Right button aim, in AIM_STEPs from straight ahead
  const endTimersRef = useRef([]);
  const animatingRef = useRef(false), gameOverRef = useRef(false);
  const rafIdRef = useRef(null), lastTsRef = useRef(null);
  const rollEventsRef = useRef([]);
  const framesRef = useRef(frames);
  const currentFrameRef = useRef(0);
  const sessionStartRef = useRef(Date.now());
  const rollCountRef = useRef(0);

  function buttonDirection() {
    const angle = aimStepRef.current * AIM_STEP * Math.PI / 180;
    return { dirX: Math.sin(angle), dirY: -Math.cos(angle) };
  }

  function draw() {
    const canvas = canvasRef.current; if (!canvas) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(w * dpr), targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) { canvas.width = targetW; canvas.height = targetH; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(canvas), color = name => css.getPropertyValue(name);
    const { tableToScreen, backY } = getProjection(w, h);

    // Back wall with rays, then the floor
    ctx.fillStyle = color("--wall"); ctx.fillRect(0, 0, w, backY);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, backY); ctx.clip();
    ctx.fillStyle = color("--rays");
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * (1 + i / 10), R = w + h;
      ctx.beginPath(); ctx.moveTo(w / 2, backY); ctx.lineTo(w / 2 + Math.cos(a) * R, backY + Math.sin(a) * R); ctx.lineTo(w / 2 + Math.cos(a + Math.PI / 20) * R, backY + Math.sin(a + Math.PI / 20) * R); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = color("--floor"); ctx.fillRect(0, backY, w, h - backY);

    const NEAR = LANE_LEN + 12; // carries the lane past the bottom edge
    const strip = (x0, x1, fill) => {
      const pts = [[x0, 0], [x1, 0], [x1, NEAR], [x0, NEAR]].map(([x, y]) => tableToScreen(x, y));
      ctx.fillStyle = fill; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.fill();
    };
    strip(-9, LANE_W + 9, INK); strip(-7, LANE_W + 7, "#4c5a63"); strip(-0.8, LANE_W + 0.8, INK); strip(0, LANE_W, color("--lane"));
    ctx.strokeStyle = color("--boards"); ctx.lineWidth = 2;
    for (let i = 1; i < 8; i++) {
      const a = tableToScreen(LANE_W * i / 8, 0), b = tableToScreen(LANE_W * i / 8, NEAR);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.fillStyle = BRICK;
    for (const i of [-2, -1, 0, 1, 2]) {
      const at = tableToScreen(LANE_W / 2 + i * 11, 150 + Math.abs(i) * 6), u = at.k;
      ctx.beginPath(); ctx.moveTo(at.x, at.y - 3.2 * u); ctx.lineTo(at.x + 1.6 * u, at.y); ctx.lineTo(at.x - 1.6 * u, at.y); ctx.fill();
    }
    ctx.fillStyle = INK; ctx.fillRect(0, backY - 2, w, 4);

    const ball = ballRef.current;
    // Anything past the end of the lane has dropped out of sight behind it.
    const things = pinsRef.current.filter(p => !p.down && p.y > 0).map(p => ({ y: p.y, paint: () => drawPin(ctx, tableToScreen(p.x, p.y), p) }));
    if (ball.y > -1) things.push({ y: ball.y, paint: () => drawBall(ctx, tableToScreen(ball.x, ball.y), ball.inGutter) });
    things.sort((a, b) => a.y - b.y);

    const aiming = !animatingRef.current && !gameOverRef.current;
    const drawArrow = () => {
      const { dirX, dirY, power = 0.9 } = aimStateRef.current || buttonDirection();
      // Reaches just short of the pins; a gentle drag gives a shorter arrow.
      const reach = (ball.y - HEAD_PIN_Y - 26) * (0.45 + 0.55 * Math.min(1, power / 0.9));
      const at = d => tableToScreen(ball.x + dirX * d, ball.y + dirY * d);
      const from = at(4), to = at(reach), len = Math.hypot(to.x - from.x, to.y - from.y), head = Math.max(16, w * 0.04);
      ctx.save(); ctx.translate(to.x, to.y); ctx.rotate(Math.atan2(to.y - from.y, to.x - from.x)); ctx.lineJoin = "round"; ctx.lineCap = "butt";
      const width = Math.max(5, head * 0.32);
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = width + 6; ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(-head, 0); ctx.stroke();
      ctx.strokeStyle = NAVY; ctx.lineWidth = width; ctx.setLineDash([head * 0.7, head * 0.45]); ctx.beginPath(); ctx.moveTo(-head, 0); ctx.lineTo(-len, 0); ctx.stroke();
      ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-head * 1.3, -head * 0.75); ctx.lineTo(-head * 1.3, head * 0.75); ctx.closePath();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 6; ctx.stroke(); ctx.fillStyle = NAVY; ctx.fill();
      ctx.restore();
    };
    // While aiming, the ball is nearest, so the arrow goes in just before it.
    things.forEach((t, i) => { if (aiming && i === things.length - 1) drawArrow(); t.paint(); });
  }

  function setupFrame(frameIdx, frameRolls) {
    ballRef.current = makeBall();
    aimStepRef.current = 0;
    // Pins that were nudged but stayed up go back to their spots.
    for (const p of pinsRef.current) { p.x = p.ox; p.y = p.oy; }
    if (needsFreshRack(frameRolls)) pinsRef.current = freshPins();
    requestAnimationFrame(draw);
  }

  function resetGame() {
    // Stop a ball still rolling, or a finished game about to change screens, from landing in the new game.
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    endTimersRef.current.forEach(clearTimeout);
    animatingRef.current = false; setRolling(false); setSign(null);
    aimRef.current.active = false; aimStateRef.current = null;
    framesRef.current = Array.from({ length: 10 }, () => []);
    setFrames(framesRef.current);
    currentFrameRef.current = 0; setCurrentFrame(0);
    rollCountRef.current = 0;
    gameOverRef.current = false;
    sessionStartRef.current = Date.now();
    setupFrame(0, []);
    setStatusMsg("Aim with Left and Right, then tap Roll.");
  }

  // Dragging works like a slingshot on screen: the arrow points straight away from the finger.
  function updatePointer(clientX, clientY) {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const proj = getProjection(canvas.clientWidth, canvas.clientHeight);
    const from = proj.tableToScreen(BALL_START.x, BALL_START.y);
    const pullX = clientX - rect.left - from.x, pullY = Math.max(clientY - rect.top - from.y, 1);
    const pullDist = Math.hypot(clientX - rect.left - from.x, clientY - rect.top - from.y);
    const up = (from.y - proj.backY) * 0.6;
    const to = proj.screenToTable(from.x - pullX / pullY * up, from.y - up);
    const dx = to.x - BALL_START.x, dy = to.y - BALL_START.y, len = Math.hypot(dx, dy);
    aimStateRef.current = { dirX: dx / len, dirY: dy / len, power: Math.min(1, pullDist / FULL_PULL), pullDist };
    draw();
  }

  function pointerDown(e) {
    if (screen !== "game" || animatingRef.current || gameOverRef.current) return;
    const canvas = canvasRef.current; if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    aimRef.current = { active: true, pointerId: e.pointerId };
    updatePointer(e.clientX, e.clientY);
  }
  function pointerMove(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    updatePointer(e.clientX, e.clientY);
  }
  function pointerUp(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    aimRef.current.active = false;
    const aim = aimStateRef.current; aimStateRef.current = null;
    if (!aim || aim.pullDist < MIN_PULL_TO_FIRE) { draw(); return; }
    throwBall(aim);
  }
  function throwBall({ dirX, dirY, power }) {
    const ball = ballRef.current, speed = power * MAX_SHOT_SPEED;
    ball.vx = dirX * speed; ball.vy = dirY * speed; ball.atRest = false;
    playRelease(power);
    rollEventsRef.current = [];
    startAnimation();
  }
  function nudgeAim(by) {
    if (animatingRef.current || gameOverRef.current) return;
    const n = Math.max(-MAX_AIM_STEPS, Math.min(MAX_AIM_STEPS, aimStepRef.current + by));
    const atEdge = n === aimStepRef.current, steps = Math.abs(n);
    aimStepRef.current = n;
    setStatusMsg(n === 0 ? "Aiming straight ahead." : `Aiming ${steps} step${steps === 1 ? "" : "s"} ${n < 0 ? "left" : "right"}.${atEdge ? " That's as far as it goes." : ""}`);
    draw();
  }
  // Speed varies a little each time, so one aim setting isn't a guaranteed strike.
  function rollWithButton() {
    if (animatingRef.current || gameOverRef.current) return;
    throwBall({ ...buttonDirection(), power: 0.86 + Math.random() * 0.1 });
  }
  function pointerCancel(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    aimRef.current.active = false; aimStateRef.current = null; draw();
  }

  function startAnimation() {
    if (animatingRef.current) return;
    animatingRef.current = true; setRolling(true); setStatusMsg("Rolling..."); lastTsRef.current = null;
    rafIdRef.current = requestAnimationFrame(loop);
  }
  function loop(ts) {
    if (lastTsRef.current == null) lastTsRef.current = ts;
    const dt = Math.min((ts - lastTsRef.current) / 1000, 0.032);
    lastTsRef.current = ts;
    const events = stepPhysics(ballRef.current, pinsRef.current, dt);
    rollEventsRef.current.push(...events);
    for (const ev of events) if (ev.type === "pin") playPinHit();
    draw();
    if (!isSettled(ballRef.current, pinsRef.current)) {
      rafIdRef.current = requestAnimationFrame(loop);
    } else {
      finalizeRoll();
    }
  }

  function finalizeRoll() {
    const wasGutter = ballRef.current.inGutter;
    let newlyDown = 0;
    for (const p of pinsRef.current) {
      if (p.down) continue;
      const disp = Math.hypot(p.x - p.ox, p.y - p.oy);
      if (disp > KNOCKDOWN_DIST) { p.down = true; newlyDown++; }
    }
    const pinsCount = wasGutter ? 0 : newlyDown;
    rollCountRef.current += 1;

    const fIdx = currentFrameRef.current;
    const newFrames = framesRef.current.map(f => [...f]);
    newFrames[fIdx] = [...newFrames[fIdx], pinsCount];
    framesRef.current = newFrames;
    setFrames(newFrames);

    const frameRolls = newFrames[fIdx];
    const over = isFrameOver(fIdx, frameRolls);

    const firstBall = isFirstBall(frameRolls.slice(0, -1));
    const clearedRack = needsFreshRack(frameRolls);
    if (firstBall && pinsCount === 10) playStrike();
    else if (wasGutter) playGutter();

    let msg, title = null;
    if (wasGutter) msg = "Gutter ball, no pins this time. Line up your next roll.";
    else if (firstBall && pinsCount === 10) { msg = "Strike! All ten pins down!"; title = "Strike!"; }
    else if (!firstBall && clearedRack && pinsCount > 0) { msg = "Spare! You cleared the rest of the pins."; title = "Spare!"; }
    else msg = `${pinsCount} pin${pinsCount === 1 ? "" : "s"} down.`;
    setStatusMsg(msg);
    setSign(title);

    if (over && fIdx >= 9) {
      gameOverRef.current = true;
      finalizeSession(computeScores(newFrames)[9]?.cumulative ?? 0, title);
      return;
    }
    // Leave the result on the lane for a moment before setting up the next roll.
    endTimersRef.current = [setTimeout(() => {
      setSign(null);
      animatingRef.current = false; setRolling(false);
      if (over) { currentFrameRef.current = fIdx + 1; setCurrentFrame(fIdx + 1); }
      setupFrame(currentFrameRef.current, over ? [] : frameRolls);
    }, title ? 1600 : 800)];
  }

  function finalizeSession(finalScore, title) {
    const dur = Date.now() - sessionStartRef.current;
    const stars = starsFor(finalScore);
    postToAirtable("Bowling", {
      Date: new Date().toLocaleDateString(), Time: new Date().toLocaleTimeString(), Game: "Bowling", Type: "session",
      Score: stars, Total: 3, "Duration (s)": Math.round(dur / 1000), "Final Score": finalScore, Rolls: rollCountRef.current,
      "Ease Rating": "—", "Enjoy Rating": "—", Platform: detectPlatform(),
    });
    setStatusMsg(`${title ? title + " " : ""}Game over. Your final score is ${finalScore}.`);
    endTimersRef.current = [setTimeout(() => speakText(BOWL_BYE, null, null), 1600), setTimeout(() => setScreen("done"), 2400)];
  }

  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  useEffect(() => {
    if (screen !== "game") return;
    const handleResize = () => draw();
    window.addEventListener("resize", handleResize);
    draw();
    return () => window.removeEventListener("resize", handleResize);
  }, [screen, theme]);

  useEffect(() => () => {
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    endTimersRef.current.forEach(clearTimeout);
    window.speechSynthesis?.cancel();
  }, []);

  const scores = computeScores(frames);

  // ── SCREENS ─────────────────────────────────────────────────────────────────
  const total = scores.filter(Boolean).pop()?.cumulative ?? 0;
  if (screen === "home") return (
    <GameHome title="Bowling" lede="Line up your aim, roll the ball, and knock down all ten pins. A classic game of aim and focus."
      art={<svg aria-hidden="true" viewBox="0 0 200 130"><g stroke={INK} strokeWidth="4" strokeLinejoin="round">{[[112, 104], [168, 104], [140, 122]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}><path d={PIN_SHAPE} fill={CREAM} /><path d="M-11-74h22M-11-64h22" stroke={BRICK} strokeWidth="6" /></g>)}<circle cx="52" cy="84" r="38" fill={NAVY} /></g><g fill={INK}><circle cx="54" cy="66" r="5" /><circle cx="70" cy="68" r="5" /><circle cx="62" cy="81" r="5" /></g></svg>}
      tts={BOWL_TTS} steps={["Tap Left or Right to aim, then tap Roll", "Or drag back from the ball and let go. Further means faster", "You get two rolls per frame, unless you strike on the first", "Ten frames make a game. Strikes and spares earn bonus points"]}
      startLabel="Start game" onStart={() => { resetGame(); setScreen("game"); }} onBack={onBack} note="No time limits · No penalties · 10 frames per game" />
  );
  if (screen === "done") return (
    <Feedback gameName="Bowling" onBack={onBack}>
      <h1>Game finished</h1><Stars count={starsFor(total)} /><p className="cg-lede">Your final score is <strong>{total}</strong>.</p>
    </Feedback>
  );
  const arrow = d => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={d} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return (
    <main className="cg bw" data-theme={theme}>
      <GameBar title="Bowling" stat={[`Frame ${currentFrame + 1} of 10`, `Score ${total}`]} onBack={onBack}
        readText={`${statusMsg} You are on frame ${currentFrame + 1} of 10, with a score of ${total}.`} />
      <Scoreboard frames={frames} scores={scores} currentFrame={currentFrame} />
      <div className="bw-lane">
        <canvas ref={canvasRef} role="img" aria-label="Bowling lane" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} />
        {sign && <div className="bw-sign" aria-hidden="true">{sign}</div>}
      </div>
      <div className="bw-controls">
        <p role="status">{statusMsg}</p>
        <div className="bw-buttons">
          <button type="button" className="cg-btn" aria-disabled={rolling} onClick={() => nudgeAim(-1)}>{arrow("M20 12H5M11 5l-7 7 7 7")}Left</button>
          <button type="button" className="cg-btn cg-btn-main" aria-disabled={rolling} onClick={rollWithButton}>Roll</button>
          <button type="button" className="cg-btn" aria-disabled={rolling} onClick={() => nudgeAim(1)}>Right{arrow("M4 12h15M13 5l7 7-7 7")}</button>
        </div>
        <div className="cg-row"><button type="button" className="cg-btn" onClick={resetGame}>Start again</button><ThemeButton theme={theme} onToggle={toggleTheme} /></div>
      </div>
    </main>
  );
}

// This flat version is the fallback for devices that can't show 3D. The 3D game (Bowling3D.jsx) shares these.
export { BOWL_BYE, Scoreboard, computeScores, isFrameOver, isFirstBall, needsFreshRack, starsFor, PIN_SHAPE, playRelease, playPinHit, playStrike, playGutter };
