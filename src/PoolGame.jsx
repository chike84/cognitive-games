import { useState, useEffect, useRef } from "react";
import { postToAirtable, speakText, detectPlatform } from "./shared.jsx";
import { useTheme, ThemeButton, GameBar, GameHome, Choice, Feedback, Stars } from "./ui.jsx";
import "./pool.css";

// ── TABLE / PHYSICS CONSTANTS ────────────────────────────────────────────────
const TABLE_W = 200, TABLE_H = 100;
const BALL_R = 4.6, POCKET_R_BASE = 7.5;
const RAIL = 13; // wooden rail around the playing surface
const MAX_PULL = 55, MAX_SHOT_SPEED = 150, MIN_PULL_TO_FIRE = 4;
const FRICTION_BASE = 1.05, MIN_SPEED = 3;
const REST_CUSHION = 0.75, REST_BALL = 0.9;
// Spin (english/follow/draw) — a simplified, feel-tuned approximation, not textbook rigid-body mechanics.
// spinTop/spinSide are velocity-equivalent scalars (same units as vx/vy), not literal angular velocity.
const SLIDE_FRICTION = 90, ROLL_FRICTION = 16;
const SPIN_SIDE_DECAY = 0.65, CURVE_FACTOR = 0.011, CUSHION_SPIN_KICK = 0.06, THROW_FACTOR = 0.16;
const SPIN_TOP_FACTOR = 0.68, SPIN_SIDE_FACTOR = 0.42;
// The rack and cue ball sit either side of the table's centre. On phones the table is drawn upright,
// so they line up along its length instead of across it; the distance between them stays the same.
const CUE_OFFSET = 28, RACK_OFFSET = -24;
const placeFor = (upright, along, across = 0) => upright ? { x: TABLE_W / 2 + along, y: TABLE_H / 2 - across } : { x: TABLE_W / 2 + across, y: TABLE_H / 2 + along };
const UPRIGHT_QUERY = "(max-width:37.5rem) and (orientation:portrait)";
const AIM_STEP = Math.PI / 180;
const POWERS = [["soft", "Soft", 0.8], ["medium", "Medium", 1.1], ["hard", "Hard", 1.4]];
const CUE_PULL_TIME = 0.32, CUE_HIT_TIME = 0.42, CUE_REST_TIME = 0.3, DROP_TIME = 0.45; // seconds, for the 3D cue and pockets
const DRAG_POWER = 1.4; // a full pull hits as hard as the Hard button
const POCKETS = [
  { x: 0, y: 0 }, { x: TABLE_W, y: 0 }, { x: 0, y: TABLE_H }, { x: TABLE_W, y: TABLE_H },
  { x: TABLE_W / 2, y: 0 }, { x: TABLE_W / 2, y: TABLE_H },
];

const DIFFICULTIES = {
  easy:   { label: "Easy",   count: 3, pocketMult: 1.35, frictionMult: 1.25, desc: "3 balls · larger pockets · settles quickly" },
  medium: { label: "Medium", count: 6, pocketMult: 1.15, frictionMult: 1.1,  desc: "6 balls · a bit more challenge" },
  hard:   { label: "Hard",   count: 9, pocketMult: 1.0,  frictionMult: 1.0,  desc: "9 balls · full challenge" },
};

// AI opponent shot-selection is a geometric heuristic (best makable pocket for the target ball, with
// obstruction checks), not a learned/trained model. Difficulty is simulated with aim/power error and
// how often the AI picks its best option vs. a worse one — not by literally seeing less of the table.
const AI_DIFFICULTIES = {
  beginner:     { label: "Beginner",     aimErrorDeg: 11,  powerNoise: 0.30, bestShotChance: 0.45, desc: "Makes plenty of mistakes — a relaxed, forgiving match" },
  intermediate: { label: "Intermediate", aimErrorDeg: 5,   powerNoise: 0.15, bestShotChance: 0.75, desc: "Solid, fairly consistent shot-making" },
  hard:         { label: "Hard",         aimErrorDeg: 1.5, powerNoise: 0.06, bestShotChance: 0.95, desc: "Rarely misses a good shot — a real challenge" },
};

// The number is the main identifier; colour is secondary.
const BALL_COLORS = ["#e58257", "#5b93ad", "#c43a34", "#e3a92f", "#7fb3a2", "#8a55b0", "#a86a35", "#2b3340", "#d98cb3"];

const POOL_TTS = `Welcome to Table Pool. A thick line shows where the white cue ball will go, and a short line shows where the ball it hits will go next. Tap the Left and Right buttons to turn your aim, choose how hard to hit, then tap Shoot. If you'd rather, drag your finger on the table instead: pull back from the cue ball and let go — the further you pull back, the harder you'll hit. A rising tone helps you line up a pocket by ear, and you can turn that audio guide off any time. There are also optional spin settings under the table. You can leave those alone for a plain, straightforward shot. Sink the balls in order, starting with number one. There's no clock, and no penalty for missing — take all the time you need. You can also play solo or against an opponent — if you choose an opponent, you'll take turns: sinking your ball keeps your turn, missing passes it over, and whoever sinks the very last ball wins. Choose your options below, then tap Start Game when you're ready.`;
const POOL_BYE = `Well played — the table's clear. That's real spatial thinking and planning, shot after shot. Come back whenever you'd like another game.`;
const POOL_BYE_WIN = `Great match — you win! That's real shot-making under pressure. Come back whenever you'd like a rematch.`;
const POOL_BYE_LOSE = `Good match — the opponent takes this one. Every game sharpens your eye. Come back whenever you're ready to try again.`;

// ── PROJECTION (seen from directly above; turned a quarter when the drawing area is upright) ──
function getProjection(w, h) {
  const upright = h > w, across = upright ? TABLE_H : TABLE_W, down = upright ? TABLE_W : TABLE_H;
  const unit = Math.min(w / (across + 2 * RAIL), h / (down + 2 * RAIL));
  const left = (w - across * unit) / 2, top = (h - down * unit) / 2;
  const tableToScreen = (x, y) => upright ? { x: left + (TABLE_H - y) * unit, y: top + x * unit } : { x: left + x * unit, y: top + y * unit };
  const screenToTable = (sx, sy) => {
    const a = (sx - left) / unit, b = (sy - top) / unit;
    return upright ? { x: b, y: TABLE_H - a } : { x: a, y: b };
  };
  return { tableToScreen, screenToTable, unit };
}

// ── RACK / GEOMETRY ───────────────────────────────────────────────────────────
function makeRack(count, upright) {
  const balls = []; const spacing = BALL_R * 2.05;
  let n = 1, row = 0;
  outer: while (n <= count) {
    const inRow = row + 1;
    for (let i = 0; i < inRow; i++) {
      if (n > count) break outer;
      const at = placeFor(upright, RACK_OFFSET + row * spacing * 0.87, (i - row / 2) * spacing);
      balls.push({ id: `b${n}`, isCue: false, num: n, ...at, vx: 0, vy: 0, spinTop: 0, spinSide: 0, r: BALL_R, color: BALL_COLORS[n - 1] });
      n++;
    }
    row++;
  }
  return balls;
}
function makeCue(upright) { return { id: "cue", isCue: true, num: 0, ...placeFor(upright, CUE_OFFSET), vx: 0, vy: 0, spinTop: 0, spinSide: 0, r: BALL_R }; }

function computeAimEndpoint(cueX, cueY, dirX, dirY, balls) {
  const margin = BALL_R;
  let tX = Infinity, tY = Infinity;
  if (dirX > 0) tX = (TABLE_W - margin - cueX) / dirX; else if (dirX < 0) tX = (margin - cueX) / dirX;
  if (dirY > 0) tY = (TABLE_H - margin - cueY) / dirY; else if (dirY < 0) tY = (margin - cueY) / dirY;
  let best = Math.min(tX, tY), hit = null;
  for (const b of balls) {
    if (b.isCue) continue;
    const ox = cueX - b.x, oy = cueY - b.y;
    const bcoef = 2 * (dirX * ox + dirY * oy);
    const ccoef = ox * ox + oy * oy - (BALL_R + b.r) * (BALL_R + b.r);
    const disc = bcoef * bcoef - 4 * ccoef;
    if (disc >= 0) {
      const t = (-bcoef - Math.sqrt(disc)) / 2;
      if (t > 0.01 && t < best) { best = t; hit = b; }
    }
  }
  if (!isFinite(best) || best < 0) best = 0;
  return { x: cueX + dirX * best, y: cueY + dirY * best, hit };
}

// ── AI OPPONENT ────────────────────────────────────────────────────────────────
// Is the straight segment (x1,y1)-(x2,y2) clear of every ball not in excludeIds, within clearRadius?
function segmentClearOfBalls(x1, y1, x2, y2, balls, excludeIds, clearRadius) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  if (len < 0.001) return true;
  const ux = dx / len, uy = dy / len;
  for (const b of balls) {
    if (excludeIds.has(b.id)) continue;
    const px = b.x - x1, py = b.y - y1;
    const t = Math.max(0, Math.min(len, px * ux + py * uy));
    const cx = x1 + ux * t, cy = y1 + uy * t;
    if (Math.hypot(b.x - cx, b.y - cy) < clearRadius) return false;
  }
  return true;
}
// Geometric heuristic, not a trained model: for each pocket, compute the "ghost ball" aim point that
// would send the target ball there, skip pockets with too sharp a cut or a blocked path, then rank the
// rest by cut angle + distance. Difficulty controls aim/power error and how often the best option is used.
function computeAIShot(balls, targetNum, aiDiffKey) {
  const cfg = AI_DIFFICULTIES[aiDiffKey];
  const cue = balls.find(b => b.isCue);
  const target = balls.find(b => !b.isCue && b.num === targetNum);
  if (!cue || !target) return null;
  const candidates = [];
  for (const p of POCKETS) {
    const pdx = p.x - target.x, pdy = p.y - target.y, pdist = Math.hypot(pdx, pdy);
    if (pdist < 0.01) continue;
    const pux = pdx / pdist, puy = pdy / pdist;
    const ghostX = target.x - pux * (BALL_R * 2), ghostY = target.y - puy * (BALL_R * 2);
    const cdx = ghostX - cue.x, cdy = ghostY - cue.y, cdist = Math.hypot(cdx, cdy);
    if (cdist < 0.01) continue;
    const cux = cdx / cdist, cuy = cdy / cdist;
    const cutAngle = Math.acos(Math.max(-1, Math.min(1, cux * pux + cuy * puy)));
    if (cutAngle > Math.PI * 0.47) continue; // ~85°, near-impossible cut — skip
    if (!segmentClearOfBalls(cue.x, cue.y, ghostX, ghostY, balls, new Set([cue.id, target.id]), BALL_R * 1.8)) continue;
    if (!segmentClearOfBalls(target.x, target.y, p.x, p.y, balls, new Set([target.id, cue.id]), BALL_R * 1.6)) continue;
    candidates.push({ dirX: cux, dirY: cuy, cdist, pdist, score: -cutAngle * 2 - (cdist + pdist) * 0.01 });
  }
  candidates.sort((a, b) => b.score - a.score);
  let chosen;
  if (candidates.length === 0) {
    const dx = target.x - cue.x, dy = target.y - cue.y, dist = Math.hypot(dx, dy) || 1;
    chosen = { dirX: dx / dist, dirY: dy / dist, cdist: dist, pdist: 40 };
  } else if (candidates.length === 1 || Math.random() < cfg.bestShotChance) {
    chosen = candidates[0];
  } else {
    chosen = candidates[1 + Math.floor(Math.random() * (candidates.length - 1))];
  }
  const errRad = (Math.random() * 2 - 1) * cfg.aimErrorDeg * Math.PI / 180;
  const cosE = Math.cos(errRad), sinE = Math.sin(errRad);
  const dirX = chosen.dirX * cosE - chosen.dirY * sinE;
  const dirY = chosen.dirX * sinE + chosen.dirY * cosE;
  const totalDist = chosen.cdist + chosen.pdist;
  let power = Math.min(1, Math.max(0.35, totalDist / 140));
  power *= 1 + (Math.random() * 2 - 1) * cfg.powerNoise;
  power = Math.min(1, Math.max(0.25, power));
  return { dirX, dirY, power };
}

// ── PHYSICS STEP ──────────────────────────────────────────────────────────────
// Spin model: simplified/feel-tuned, not textbook rigid-body billiards. spinTop/spinSide are
// velocity-equivalent scalars. A struck ball starts "sliding" (fast friction converts speed<->spinTop
// toward each other); once they roughly match, it "rolls" (much gentler friction) — the classic
// skid-then-roll two-phase deceleration. spinSide gradually curves the path and decays via cloth friction.
function applySpinFriction(b, dt, frictionRate) {
  const speed = Math.hypot(b.vx, b.vy);
  if (speed < 0.001 && Math.abs(b.spinTop) < 0.5 && Math.abs(b.spinSide) < 0.5) {
    b.vx = 0; b.vy = 0; b.spinTop = 0; b.spinSide = 0;
    return;
  }
  const dirX = speed > 0.001 ? b.vx / speed : 0;
  const dirY = speed > 0.001 ? b.vy / speed : 0;
  const slip = speed - b.spinTop;
  let newSpeed, newSpinTop;
  if (Math.abs(slip) > 1.2) {
    const rate = SLIDE_FRICTION * frictionRate * dt;
    newSpeed = Math.max(0, speed - Math.sign(slip) * Math.min(rate, Math.abs(slip)));
    newSpinTop = b.spinTop + Math.sign(slip) * Math.min(rate * 1.3, Math.abs(slip) * 0.9);
  } else {
    const rate = ROLL_FRICTION * frictionRate * dt;
    newSpeed = Math.max(0, speed - rate);
    const sign = Math.sign(b.spinTop) || 1;
    newSpinTop = sign * Math.max(0, Math.abs(b.spinTop) - rate);
  }
  let ndirX = dirX, ndirY = dirY;
  if (Math.abs(b.spinSide) > 0.5 && newSpeed > 0.5 && speed > 0.001) {
    const curveAmt = b.spinSide * CURVE_FACTOR * dt * 60;
    ndirX = dirX - dirY * curveAmt; ndirY = dirY + dirX * curveAmt;
    const nlen = Math.hypot(ndirX, ndirY) || 1;
    ndirX /= nlen; ndirY /= nlen;
  }
  b.vx = ndirX * newSpeed; b.vy = ndirY * newSpeed;
  b.spinTop = newSpinTop;
  b.spinSide *= Math.exp(-SPIN_SIDE_DECAY * dt);
  if (Math.abs(b.spinSide) < 0.05) b.spinSide = 0;
  if (newSpeed < MIN_SPEED && Math.abs(b.spinTop) < MIN_SPEED) { b.vx = 0; b.vy = 0; b.spinTop = 0; }
}
// A struck ball that ends a collision nearly stopped but still holding real spin visibly continues
// forward (follow, positive spinTop) or rolls back (draw, negative spinTop) — the dramatic case players
// expect from english. Deliberately only fires near a near-stop; normal shots are unaffected.
function applyDrawFollowKick(b, dirX, dirY) {
  const speed = Math.hypot(b.vx, b.vy);
  if (speed > 12 || Math.abs(b.spinTop) < 8) return;
  const kick = b.spinTop * 0.55;
  b.vx += dirX * kick; b.vy += dirY * kick;
  b.spinTop *= 0.35;
}
function stepPhysics(balls, dt, pocketR, frictionRate) {
  const events = [];
  for (const b of balls) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    applySpinFriction(b, dt, frictionRate);
  }
  const sunk = [];
  for (const b of balls) {
    for (const p of POCKETS) {
      if (Math.hypot(b.x - p.x, b.y - p.y) < pocketR) { sunk.push(b); events.push({ type: "pocket", num: b.num, isCue: b.isCue, ball: b, pocket: p }); break; }
    }
  }
  const sunkIds = new Set(sunk.map(b => b.id));
  const live = balls.filter(b => !sunkIds.has(b.id));
  for (const b of live) {
    let bounced = false;
    if (b.x - b.r < 0) { b.x = b.r; b.vx = -b.vx * REST_CUSHION; bounced = true; }
    else if (b.x + b.r > TABLE_W) { b.x = TABLE_W - b.r; b.vx = -b.vx * REST_CUSHION; bounced = true; }
    if (b.y - b.r < 0) { b.y = b.r; b.vy = -b.vy * REST_CUSHION; bounced = true; }
    else if (b.y + b.r > TABLE_H) { b.y = TABLE_H - b.r; b.vy = -b.vy * REST_CUSHION; bounced = true; }
    if (bounced) {
      const spd = Math.hypot(b.vx, b.vy);
      if (Math.abs(b.spinSide) > 1 && spd > 0.5) {
        const tx = -b.vy / spd, ty = b.vx / spd;
        b.vx += tx * b.spinSide * CUSHION_SPIN_KICK; b.vy += ty * b.spinSide * CUSHION_SPIN_KICK;
      }
      b.spinSide *= 0.75; b.spinTop *= 0.85;
      if (spd > 5) events.push({ type: "cushion", speed: spd });
    }
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b2 = live[j];
      const dx = b2.x - a.x, dy = b2.y - a.y, dist = Math.hypot(dx, dy), minD = a.r + b2.r;
      if (dist > 0 && dist < minD) {
        const nx = dx / dist, ny = dy / dist, overlap = minD - dist;
        a.x -= nx * overlap / 2; a.y -= ny * overlap / 2; b2.x += nx * overlap / 2; b2.y += ny * overlap / 2;
        const relVel = (b2.vx - a.vx) * nx + (b2.vy - a.vy) * ny;
        if (relVel < 0) {
          const preASpeed = Math.hypot(a.vx, a.vy), preBSpeed = Math.hypot(b2.vx, b2.vy);
          const preADirX = preASpeed > 0.5 ? a.vx / preASpeed : nx, preADirY = preASpeed > 0.5 ? a.vy / preASpeed : ny;
          const preBDirX = preBSpeed > 0.5 ? b2.vx / preBSpeed : -nx, preBDirY = preBSpeed > 0.5 ? b2.vy / preBSpeed : -ny;
          const impulse = -(1 + REST_BALL) * relVel / 2;
          a.vx -= impulse * nx; a.vy -= impulse * ny; b2.vx += impulse * nx; b2.vy += impulse * ny;
          const tx = -ny, ty = nx;
          if (Math.abs(a.spinSide) > 1) { b2.vx += tx * a.spinSide * THROW_FACTOR; b2.vy += ty * a.spinSide * THROW_FACTOR; }
          if (Math.abs(b2.spinSide) > 1) { a.vx += tx * b2.spinSide * THROW_FACTOR; a.vy += ty * b2.spinSide * THROW_FACTOR; }
          applyDrawFollowKick(a, preADirX, preADirY);
          applyDrawFollowKick(b2, preBDirX, preBDirY);
          const impactSpeed = Math.abs(relVel);
          if (impactSpeed > 5) events.push({ type: "collision", num: a.isCue ? b2.num : a.num, impactSpeed });
        }
      }
    }
  }
  return { events, live };
}

// ── AUDIO (Web Audio synthesis — no navigator.vibrate on iOS Safari, so audio carries all "feel" cues) ──
// No external sample files are used (this environment's network policy blocks fetching third-party
// audio assets), so realism here comes from layered noise-based synthesis, a synthesized "room" reverb
// send, and per-hit random jitter (pitch/duration/gain) so repeated hits don't sound identical.
let audioCtx = null, humOsc = null, humGain = null, reverbSend = null;
function getCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}
function getReverbSend(ctx) {
  if (reverbSend) return reverbSend;
  const convolver = ctx.createConvolver();
  const dur = 0.9, decayPow = 3.2;
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, decayPow);
  }
  convolver.buffer = ir;
  reverbSend = ctx.createGain(); reverbSend.gain.value = 0.16;
  reverbSend.connect(convolver).connect(ctx.destination);
  return reverbSend;
}
const jitter = (base, pct) => base * (1 + (Math.random() * 2 - 1) * pct);
function tone(freq, { duration = 0.15, type = "sine", peak = 0.25, attack = 0.005, glideTo = null } = {}) {
  try {
    const ctx = getCtx(), t0 = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(glideTo, 1), t0 + duration);
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain); gain.connect(ctx.destination); gain.connect(getReverbSend(ctx));
    osc.start(); osc.stop(t0 + duration + 0.02);
  } catch (e) { /* audio unavailable — game remains playable via visuals/TTS */ }
}
function createNoiseBuffer(ctx, duration) {
  const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
function noiseBurst(t0, dur, { filterType = "bandpass", freq = 1500, q = 0.85, peak = 0.2 } = {}) {
  try {
    const ctx = getCtx();
    const src = ctx.createBufferSource(); src.buffer = createNoiseBuffer(ctx, dur);
    const filt = ctx.createBiquadFilter(); filt.type = filterType; filt.frequency.value = freq; filt.Q.value = q;
    const gain = ctx.createGain(); gain.gain.setValueAtTime(peak, t0); gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filt).connect(gain); gain.connect(ctx.destination); gain.connect(getReverbSend(ctx));
    src.start(t0); src.stop(t0 + dur + 0.01);
  } catch (e) { /* ignore */ }
}
const ballFreq = n => 220 * Math.pow(2, ((n || 1) - 1) / 7);
function playCueStrike(power) {
  const ctx = getCtx(), t0 = ctx.currentTime;
  noiseBurst(t0, 0.045, { filterType: "bandpass", freq: jitter(1700 + power * 1600, 0.08), q: 0.85, peak: jitter(0.24 + power * 0.3, 0.1) });
  tone(jitter(95, 0.04), { duration: 0.07, type: "sine", peak: 0.1 + 0.14 * power, glideTo: 55 });
}
function playCollision(num, impactSpeed) {
  const ctx = getCtx(), t0 = ctx.currentTime;
  tone(jitter(ballFreq(num), 0.03), { duration: jitter(0.09, 0.15), type: "triangle", peak: Math.min(0.35, 0.12 + impactSpeed / 300) });
  noiseBurst(t0, 0.02, { filterType: "highpass", freq: jitter(3400, 0.15), q: 0.7, peak: Math.min(0.18, 0.05 + impactSpeed / 500) });
}
function playCushion(speed) {
  const ctx = getCtx(), t0 = ctx.currentTime;
  tone(jitter(130, 0.08), { duration: jitter(0.11, 0.15), type: "sine", peak: Math.min(0.25, 0.08 + speed / 400), glideTo: 95 });
  noiseBurst(t0, 0.06, { filterType: "lowpass", freq: 600, q: 0.6, peak: Math.min(0.16, 0.05 + speed / 500) });
}
function playPocketSink(num) {
  const ctx = getCtx(), t0 = ctx.currentTime, f = ballFreq(num);
  tone(f, { duration: 0.22, type: "sine", peak: 0.3, glideTo: f * 2 });
  noiseBurst(t0 + 0.05, 0.32, { filterType: "bandpass", freq: 480, q: 0.55, peak: 0.09 });
}
function startHum() {
  try {
    const ctx = getCtx();
    humOsc = ctx.createOscillator(); humOsc.type = "sine";
    humGain = ctx.createGain(); humGain.gain.setValueAtTime(0, ctx.currentTime);
    humGain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 0.05);
    humOsc.frequency.setValueAtTime(260, ctx.currentTime);
    humOsc.connect(humGain).connect(ctx.destination);
    humOsc.start();
  } catch (e) { /* ignore */ }
}
function updateHum(freq) { if (!humOsc) return; try { humOsc.frequency.setTargetAtTime(freq, getCtx().currentTime, 0.05); } catch (e) {} }
function stopHum() {
  if (!humOsc) return;
  try { const ctx = getCtx(); humGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08); humOsc.stop(ctx.currentTime + 0.1); } catch (e) {}
  humOsc = null; humGain = null;
}
function humFreqForAim(cueX, cueY, dirX, dirY) {
  let minDist = Infinity;
  for (const p of POCKETS) {
    const wx = p.x - cueX, wy = p.y - cueY, t = wx * dirX + wy * dirY;
    if (t <= 0) continue;
    const cx = cueX + dirX * t, cy = cueY + dirY * t, d = Math.hypot(p.x - cx, p.y - cy);
    if (d < minDist) minDist = d;
  }
  const threshold = 26, prox = Math.max(0, 1 - Math.min(minDist, threshold) / threshold);
  return 260 + prox * 500;
}

// ── CANVAS DRAWING ────────────────────────────────────────────────────────────
const INK = "#1f2a37", CREAM = "#fffdf6", MUSTARD = "#f3c75a";
function circle(ctx, x, y, r, fill, stroke, lineWidth) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}
// `solid` is false when the 3D view underneath has already drawn the ball itself.
function drawBall(ctx, x, y, r, b, isTarget, solid) {
  // The ball to aim for gets a thick ring with a gap, so it stands out by shape as well as colour.
  if (isTarget) circle(ctx, x, y, r * 1.5, null, MUSTARD, Math.max(3, r * 0.26));
  if (solid) {
    circle(ctx, x, y, r, b.isCue ? CREAM : b.color, CREAM, Math.max(1.5, r * 0.12));
    circle(ctx, x, y, r * 0.93, null, INK, Math.max(1.5, r * 0.14));
  }
  if (!solid) circle(ctx, x - r * 0.52, y - r * 0.55, r * 0.13, "rgba(255,255,255,.9)"); // shine
  if (b.isCue) return;
  circle(ctx, x, y, r * (solid ? 0.66 : 0.6), CREAM);
  ctx.fillStyle = INK; ctx.font = `700 ${r * (solid ? 1.25 : 1.18)}px "Atkinson Hyperlegible", Verdana, sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(b.num), x, y + r * 0.07);
}

// ── COMPONENT ─────────────────────────────────────────────────────────────────
// createScene draws the table in 3D (see pool3d/scene.js). Without it, the table is drawn flat.
export default function PoolGame({ onBack, createScene }) {
  const [screen, setScreen] = useState("home");
  const [difficulty, setDifficulty] = useState("easy");
  const [targetNum, setTargetNum] = useState(1);
  const [sunkNumbers, setSunkNumbers] = useState([]);
  const [shots, setShots] = useState(0);
  const [statusMsg, setStatusMsg] = useState("");
  const [audioGuideOn, setAudioGuideOn] = useState(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem("poolAudioGuide") : null;
    return saved === null ? true : saved === "true";
  });
  const [strikeV, setStrikeV] = useState("center");
  const [strikeH, setStrikeH] = useState("center");
  const [mode, setMode] = useState("solo");
  const [aiDifficulty, setAiDifficulty] = useState("beginner");
  const [turn, setTurn] = useState("player");
  const [moving, setMoving] = useState(false);
  const [powerKey, setPowerKey] = useState("medium");
  const [result, setResult] = useState(null);
  const [theme, toggleTheme] = useTheme();

  const canvasRef = useRef(null), powerMeterRef = useRef(null);
  const sceneCanvasRef = useRef(null), sceneRef = useRef(null);
  const strikeRef = useRef(null); // the 3D cue being drawn back and swung: { aim, hit, time, done }
  const dropsRef = useRef([]); // balls falling into pockets in the 3D view
  const ballsRef = useRef([]);
  const aimRef = useRef({ active: false, pointerId: null });
  const aimStateRef = useRef(null); // a drag in progress, or the opponent lining up
  const buttonAngleRef = useRef(-Math.PI / 2); // aim set with the Left / Right buttons
  const holdRef = useRef({ timer: null, repeated: false });
  const uprightRef = useRef(false);
  const animatingRef = useRef(false), roundOverRef = useRef(false);
  const rafIdRef = useRef(null), lastTsRef = useRef(null);
  const shotEventsRef = useRef([]);
  const sunkNumbersRef = useRef([]), targetRef = useRef(1), shotsCountRef = useRef(0);
  const sessionStartRef = useRef(Date.now());
  const turnRef = useRef("player"), lastSinkerRef = useRef(null);
  const aiTurnTimeoutsRef = useRef([]);

  const ballCount = DIFFICULTIES[difficulty].count;

  const playersTurn = () => !animatingRef.current && !roundOverRef.current && (mode !== "vsAI" || turnRef.current === "player");
  const buttonAim = () => ({ dirX: Math.cos(buttonAngleRef.current), dirY: Math.sin(buttonAngleRef.current) });

  function draw() {
    const canvas = canvasRef.current; if (!canvas) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.round(w * dpr), targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) { canvas.width = targetW; canvas.height = targetH; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { tableToScreen, unit } = getProjection(w, h);
    const pocketR = POCKET_R_BASE * DIFFICULTIES[difficulty].pocketMult * unit;
    const balls = ballsRef.current, cue = balls.find(q => q.isCue);
    const aim = animatingRef.current ? null : aimStateRef.current || (playersTurn() ? buttonAim() : null);
    const scene = sceneRef.current;
    if (scene) {
      const css = getComputedStyle(canvas), strike = strikeRef.current;
      let stick = null;
      if (strike) {
        // Draw back smoothly, swing through, then rest a moment where the ball was.
        const far = 3 + 13 * Math.min(1, strike.aim.power), t = strike.time, from = strike.gap;
        const gap = t < CUE_PULL_TIME ? from + (far - from) * Math.sin(t / CUE_PULL_TIME * Math.PI / 2) : Math.max(0, far * (1 - (t - CUE_PULL_TIME) / (CUE_HIT_TIME - CUE_PULL_TIME)));
        stick = { x: strike.x, y: strike.y, dirX: strike.aim.dirX, dirY: strike.aim.dirY, gap };
      } else if (aim && cue) stick = { x: cue.x, y: cue.y, dirX: aim.dirX, dirY: aim.dirY, gap: restingGap() };
      scene.render({ balls, drops: dropsRef.current, stick, pocketR: pocketR / unit, unit, upright: h > w, colors: { felt: css.getPropertyValue("--felt").trim(), wood: css.getPropertyValue("--board").trim() } });
    }

    if (!scene) {
      // The rail is the canvas's own CSS background; this is the felt inside it.
      const a = tableToScreen(0, 0), b = tableToScreen(TABLE_W, TABLE_H);
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), tw = Math.abs(b.x - a.x), th = Math.abs(b.y - a.y);
      ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--felt"); ctx.fillRect(x0, y0, tw, th);
      ctx.strokeStyle = INK; ctx.lineWidth = Math.max(3, unit * 1.4); ctx.strokeRect(x0, y0, tw, th);

      for (const p of POCKETS) {
        const sp = tableToScreen(p.x, p.y);
        circle(ctx, sp.x, sp.y, pocketR, "#0d1218", CREAM, Math.max(2, unit));
      }
    }

    if (aim && cue) {
      const end = computeAimEndpoint(cue.x, cue.y, aim.dirX, aim.dirY, balls);
      const line = (from, to, color, width, dash = []) => {
        const p1 = tableToScreen(from.x, from.y), p2 = tableToScreen(to.x, to.y);
        ctx.lineCap = "round";
        for (const [c, lw] of [[INK, width + 4], [color, width]]) {
          ctx.setLineDash(dash); ctx.strokeStyle = c; ctx.lineWidth = lw;
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        }
        ctx.setLineDash([]);
      };
      const width = Math.max(3, unit * 1.2);
      const start = scene ? { x: cue.x + aim.dirX * BALL_R, y: cue.y + aim.dirY * BALL_R } : cue; // the 3D ball is underneath, so start at its edge
      if (!scene || Math.hypot(end.x - cue.x, end.y - cue.y) > BALL_R) line(start, end, "#ffffff", width, [unit * 4, unit * 4.5]);
      if (end.hit) {
        const dx = end.hit.x - end.x, dy = end.hit.y - end.y, d = Math.hypot(dx, dy) || 1;
        line(scene ? { x: end.hit.x + dx / d * BALL_R, y: end.hit.y + dy / d * BALL_R } : end.hit, { x: end.hit.x + dx / d * 22, y: end.hit.y + dy / d * 22 }, MUSTARD, width);
      }
      const ghost = tableToScreen(end.x, end.y);
      circle(ctx, ghost.x, ghost.y, BALL_R * unit, null, "#ffffff", Math.max(2, unit * 0.7));
    }
    for (const q of balls) {
      const sp = tableToScreen(q.x, q.y);
      drawBall(ctx, sp.x, sp.y, q.r * unit, q, q.num === targetRef.current && !q.isCue, !scene);
    }

    const meter = powerMeterRef.current;
    if (meter) {
      meter.style.visibility = aimStateRef.current && !animatingRef.current ? "visible" : "hidden";
      if (aimStateRef.current) meter.firstChild.style.width = `${Math.round(aimStateRef.current.power * 100)}%`;
    }
  }

  // Start each shot already pointing at the ball to sink; the player adjusts from there.
  function aimAtTarget() {
    const cue = ballsRef.current.find(b => b.isCue), target = ballsRef.current.find(b => b.num === targetRef.current && !b.isCue);
    if (cue && target) buttonAngleRef.current = Math.atan2(target.y - cue.y, target.x - cue.x);
  }
  // How far the 3D cue sits behind the ball: further back the harder you pull.
  function restingGap() { return 1.5 + (aimStateRef.current ? 13 * Math.min(1, aimStateRef.current.power) : 0); }
  // In 3D the cue swings first and `hit` runs as it lands; otherwise the ball is hit straight away.
  function takeShot(aim, hit) {
    shotEventsRef.current = [];
    const cue = ballsRef.current.find(b => b.isCue);
    if (sceneRef.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      getCtx(); // phones only allow sound that starts from a tap, so wake it now
      strikeRef.current = { aim, hit, x: cue.x, y: cue.y, gap: restingGap(), time: 0, done: false };
    } else hit();
    aimStateRef.current = null;
    startAnimation();
  }
  function nudgeAim(steps) {
    if (!playersTurn()) return;
    buttonAngleRef.current += steps * AIM_STEP;
    const cue = ballsRef.current.find(b => b.isCue); if (!cue) return;
    const { dirX, dirY } = buttonAim(), { hit } = computeAimEndpoint(cue.x, cue.y, dirX, dirY, ballsRef.current);
    setStatusMsg(hit ? `Aiming at the ${hit.num} ball.` : "Aiming at the edge of the table.");
    if (audioGuideOn) tone(humFreqForAim(cue.x, cue.y, dirX, dirY), { duration: 0.12, peak: 0.08 });
    draw();
  }
  // Holding Left or Right keeps turning, after a short pause.
  function startHold(steps) {
    stopHold();
    holdRef.current.repeated = false;
    const again = () => { holdRef.current.repeated = true; nudgeAim(steps); holdRef.current.timer = setTimeout(again, 90); };
    holdRef.current.timer = setTimeout(again, 450);
  }
  function stopHold() { clearTimeout(holdRef.current.timer); }
  function clickAim(steps) {
    if (holdRef.current.repeated) { holdRef.current.repeated = false; return; }
    nudgeAim(steps);
  }
  function shootWithButton() {
    if (playersTurn()) shoot({ ...buttonAim(), power: POWERS.find(([key]) => key === powerKey)[2] });
  }

  function clearAITimeouts() {
    for (const id of aiTurnTimeoutsRef.current) clearTimeout(id);
    aiTurnTimeoutsRef.current = [];
  }

  function setupTable(diffKey) {
    // Stop anything still rolling, or a finished game about to change screens, from landing in the new game.
    clearAITimeouts();
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    animatingRef.current = false; setMoving(false); strikeRef.current = null; dropsRef.current = [];
    aimRef.current.active = false; aimStateRef.current = null; stopHum();
    const diff = DIFFICULTIES[diffKey];
    uprightRef.current = window.matchMedia(UPRIGHT_QUERY).matches;
    ballsRef.current = [...makeRack(diff.count, uprightRef.current), makeCue(uprightRef.current)];
    sunkNumbersRef.current = []; setSunkNumbers([]);
    targetRef.current = 1; setTargetNum(1);
    shotsCountRef.current = 0; setShots(0);
    sessionStartRef.current = Date.now();
    roundOverRef.current = false;
    turnRef.current = "player"; setTurn("player");
    lastSinkerRef.current = null;
    setStrikeV("center"); setStrikeH("center");
    aimAtTarget();
    setStatusMsg(mode === "vsAI" ? "Your turn. Sink the 1 ball first." : "Sink the 1 ball first. Aim, then tap Shoot.");
    requestAnimationFrame(draw);
  }

  function updatePointer(clientX, clientY) {
    const canvas = canvasRef.current; if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const proj = getProjection(rect.width, rect.height);
    const pt = proj.screenToTable(clientX - rect.left, clientY - rect.top);
    const cue = ballsRef.current.find(b => b.isCue); if (!cue) return;
    const pullX = pt.x - cue.x, pullY = pt.y - cue.y, pullDist = Math.hypot(pullX, pullY);
    let dirX = 0, dirY = -1;
    if (pullDist > 0.001) { dirX = -pullX / pullDist; dirY = -pullY / pullDist; }
    const power = Math.min(pullDist, MAX_PULL) / MAX_PULL;
    aimStateRef.current = { dirX, dirY, power, pullDist };
    if (audioGuideOn) updateHum(humFreqForAim(cue.x, cue.y, dirX, dirY));
    draw();
  }

  function pointerDown(e) {
    if (screen !== "game" || animatingRef.current || roundOverRef.current) return;
    if (mode === "vsAI" && turnRef.current !== "player") return;
    const canvas = canvasRef.current; if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    aimRef.current = { active: true, pointerId: e.pointerId };
    if (audioGuideOn) startHum();
    updatePointer(e.clientX, e.clientY);
  }
  function pointerMove(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    updatePointer(e.clientX, e.clientY);
  }
  function pointerUp(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    aimRef.current.active = false;
    stopHum();
    const aim = aimStateRef.current;
    if (!aim || aim.pullDist < MIN_PULL_TO_FIRE) { aimStateRef.current = null; draw(); return; }
    shoot({ ...aim, power: aim.power * DRAG_POWER });
  }
  function shoot(aim) {
    const cue = ballsRef.current.find(b => b.isCue); if (!cue) return;
    const speed = aim.power * MAX_SHOT_SPEED;
    const vOffset = strikeV === "top" ? 1 : strikeV === "bottom" ? -1 : 0;
    const hOffset = strikeH === "right" ? 1 : strikeH === "left" ? -1 : 0;
    shotsCountRef.current += 1; setShots(shotsCountRef.current);
    takeShot(aim, () => {
      cue.vx = aim.dirX * speed; cue.vy = aim.dirY * speed;
      cue.spinTop = vOffset * speed * SPIN_TOP_FACTOR;
      cue.spinSide = hOffset * speed * SPIN_SIDE_FACTOR;
      playCueStrike(Math.min(1, aim.power));
    });
  }
  function pointerCancel(e) {
    if (!aimRef.current.active || aimRef.current.pointerId !== e.pointerId) return;
    aimRef.current.active = false; stopHum(); aimStateRef.current = null; draw();
  }

  function startAnimation() {
    if (animatingRef.current) return;
    animatingRef.current = true; setMoving(true); lastTsRef.current = null;
    rafIdRef.current = requestAnimationFrame(loop);
  }
  function loop(ts) {
    if (lastTsRef.current == null) lastTsRef.current = ts;
    const dt = Math.min((ts - lastTsRef.current) / 1000, 0.13);
    lastTsRef.current = ts;
    const strike = strikeRef.current;
    if (strike) {
      strike.time += dt;
      if (strike.time < CUE_HIT_TIME) { draw(); rafIdRef.current = requestAnimationFrame(loop); return; }
      if (!strike.done) { strike.done = true; strike.hit(); }
      if (strike.time > CUE_HIT_TIME + CUE_REST_TIME) strikeRef.current = null;
    }
    const diff = DIFFICULTIES[difficulty];
    const pocketR = POCKET_R_BASE * diff.pocketMult;
    const frictionRate = FRICTION_BASE * diff.frictionMult;
    // Several small steps when a device draws slowly, so the balls still move at their proper speed.
    const events = [], steps = Math.max(1, Math.ceil(dt / 0.032));
    for (let i = 0; i < steps; i++) {
      const step = stepPhysics(ballsRef.current, dt / steps, pocketR, frictionRate);
      ballsRef.current = step.live; events.push(...step.events);
    }
    const live = ballsRef.current;
    shotEventsRef.current.push(...events);
    for (const ev of events) {
      if (ev.type === "collision") playCollision(ev.num, ev.impactSpeed);
      else if (ev.type === "cushion") playCushion(ev.speed);
      else if (ev.type === "pocket") {
        playPocketSink(ev.num);
        if (sceneRef.current) dropsRef.current.push({ ...ev.ball, pocket: ev.pocket, t: 0 });
      }
    }
    for (const d of dropsRef.current) {
      d.t += dt / DROP_TIME;
      d.x += (d.pocket.x - d.x) * Math.min(1, dt * 9); d.y += (d.pocket.y - d.y) * Math.min(1, dt * 9);
    }
    dropsRef.current = dropsRef.current.filter(d => d.t < 1);
    draw();
    const stillMoving = live.some(b => b.vx !== 0 || b.vy !== 0) || dropsRef.current.length > 0 || strikeRef.current;
    if (stillMoving) { rafIdRef.current = requestAnimationFrame(loop); }
    else { animatingRef.current = false; setMoving(false); finalizeShot(shotEventsRef.current); shotEventsRef.current = []; }
  }

  function scheduleAITurn() {
    setStatusMsg("Opponent's turn — lining up...");
    if (audioGuideOn) speakText("Opponent's turn.", null, null);
    const t1 = setTimeout(() => {
      const shot = computeAIShot(ballsRef.current, targetRef.current, aiDifficulty);
      if (!shot) return;
      aimStateRef.current = { dirX: shot.dirX, dirY: shot.dirY, power: shot.power, pullDist: MAX_PULL };
      draw();
      const t2 = setTimeout(() => fireAIShot(shot), 900);
      aiTurnTimeoutsRef.current.push(t2);
    }, 700);
    aiTurnTimeoutsRef.current.push(t1);
  }

  function fireAIShot(shot) {
    const cue = ballsRef.current.find(b => b.isCue); if (!cue) return;
    const speed = shot.power * MAX_SHOT_SPEED;
    shotsCountRef.current += 1; setShots(shotsCountRef.current);
    takeShot(shot, () => {
      cue.vx = shot.dirX * speed; cue.vy = shot.dirY * speed;
      cue.spinTop = 0; cue.spinSide = 0;
      playCueStrike(shot.power);
    });
  }

  function finalizeShot(events) {
    const prevTarget = targetRef.current;
    const shooter = turnRef.current;
    const sunkEvents = events.filter(e => e.type === "pocket");
    const cueSunk = sunkEvents.some(e => e.isCue);
    const newlySunkNums = sunkEvents.filter(e => !e.isCue).map(e => e.num);
    let sunkList = sunkNumbersRef.current;
    if (newlySunkNums.length) {
      sunkList = [...sunkList, ...newlySunkNums]; sunkNumbersRef.current = sunkList; setSunkNumbers(sunkList);
      lastSinkerRef.current = shooter;
    }
    if (cueSunk) ballsRef.current = [...ballsRef.current, makeCue(uprightRef.current)];

    const remaining = [];
    for (let n = 1; n <= ballCount; n++) if (!sunkList.includes(n)) remaining.push(n);
    const newTarget = remaining.length ? Math.min(...remaining) : null;
    setTargetNum(newTarget); targetRef.current = newTarget;
    aimAtTarget();
    requestAnimationFrame(draw);

    const sunkTarget = newlySunkNums.includes(prevTarget);
    const continues = sunkTarget && !cueSunk;
    let msg;

    if (remaining.length === 0) {
      roundOverRef.current = true;
      if (mode === "vsAI") {
        const winner = lastSinkerRef.current;
        msg = winner === "player" ? "You win! You sank the last ball." : "Opponent wins this round — they sank the last ball.";
        setStatusMsg(msg);
        if (audioGuideOn) speakText(msg, null, null);
        finalizeSession(winner);
      } else {
        msg = "Table cleared — every ball is in!";
        setStatusMsg(msg);
        if (audioGuideOn) speakText(msg, null, null);
        finalizeSession(null);
      }
      return;
    }

    if (mode === "vsAI") {
      if (continues) {
        msg = shooter === "player"
          ? `Nice shot! The ${prevTarget} ball is in. Aim for the ${newTarget} ball next.`
          : `Opponent sinks the ${prevTarget} ball and keeps their turn — next up is the ${newTarget} ball.`;
        setStatusMsg(msg);
        if (audioGuideOn) speakText(msg, null, null);
        if (shooter === "ai") scheduleAITurn();
      } else {
        const nextTurn = shooter === "player" ? "ai" : "player";
        turnRef.current = nextTurn; setTurn(nextTurn);
        if (shooter === "player") {
          msg = cueSunk ? "Scratch — the cue ball went in. Opponent's turn." : newlySunkNums.length ? `That sinks the ${newlySunkNums[0]}, but not your target — opponent's turn.` : "Missed — opponent's turn.";
        } else {
          msg = cueSunk ? "Opponent scratched — the cue ball went in. Your turn!" : newlySunkNums.length ? "Opponent sank the wrong ball — your turn!" : "Opponent missed — your turn!";
        }
        setStatusMsg(msg);
        if (audioGuideOn) speakText(msg, null, null);
        if (nextTurn === "ai") scheduleAITurn();
      }
      return;
    }

    if (sunkTarget) msg = `Nice shot! The ${prevTarget} ball is in. Aim for the ${newTarget} ball next.`;
    else if (cueSunk) msg = "The cue ball went in — no penalty, it's back on the table. Aim when you're ready.";
    else if (newlySunkNums.length) msg = `That wasn't the ${prevTarget} ball, but no penalty — the ${prevTarget} ball is still what you're after.`;
    else msg = `Line up your next shot for the ${prevTarget} ball.`;
    setStatusMsg(msg);
    if (audioGuideOn) speakText(msg, null, null);
  }

  function finalizeSession(winner) {
    const later = (fn, ms) => aiTurnTimeoutsRef.current.push(setTimeout(fn, ms));
    const dur = Date.now() - sessionStartRef.current;
    const shotsN = shotsCountRef.current;
    if (mode === "vsAI") {
      postToAirtable("Table Pool", {
        Date: new Date().toLocaleDateString(), Time: new Date().toLocaleTimeString(), Game: "Table Pool", Type: "session",
        Score: winner === "player" ? 1 : 0, Total: 1, "Duration (s)": Math.round(dur / 1000), Shots: shotsN, "Balls Sunk": ballCount,
        Difficulty: DIFFICULTIES[difficulty].label, Mode: "VS AI", "AI Difficulty": AI_DIFFICULTIES[aiDifficulty].label, Winner: winner,
        "Ease Rating": "—", "Enjoy Rating": "—", Platform: detectPlatform(),
      });
      setResult({ winner });
      later(() => speakText(winner === "player" ? POOL_BYE_WIN : POOL_BYE_LOSE, null, null), 1800);
    } else {
      const stars = shotsN <= ballCount + 2 ? 3 : shotsN <= ballCount + 5 ? 2 : 1;
      postToAirtable("Table Pool", {
        Date: new Date().toLocaleDateString(), Time: new Date().toLocaleTimeString(), Game: "Table Pool", Type: "session",
        Score: stars, Total: 3, "Duration (s)": Math.round(dur / 1000), Shots: shotsN, "Balls Sunk": ballCount,
        Difficulty: DIFFICULTIES[difficulty].label, Mode: "Solo", "Ease Rating": "—", "Enjoy Rating": "—", Platform: detectPlatform(),
      });
      setResult({ stars, shots: shotsN });
      later(() => speakText(POOL_BYE, null, null), 1800);
    }
    later(() => setScreen("done"), 2600);
  }

  useEffect(() => {
    if (screen !== "game" || !createScene) return;
    const canvas = sceneCanvasRef.current;
    try { sceneRef.current = createScene(canvas, { width: TABLE_W, height: TABLE_H, pockets: POCKETS, ballR: BALL_R }); }
    catch (error) { console.error("3D table:", error); return; } // carry on with the flat table
    sceneRef.current.resize();
    const redraw = () => draw(); // phones can drop the picture while the app is in the background
    canvas.addEventListener("webglcontextrestored", redraw);
    return () => { canvas.removeEventListener("webglcontextrestored", redraw); sceneRef.current.dispose(); sceneRef.current = null; };
  }, [screen]);
  useEffect(() => {
    if (screen !== "game") return;
    const handleResize = () => { sceneRef.current?.resize(); draw(); };
    window.addEventListener("resize", handleResize);
    draw();
    return () => window.removeEventListener("resize", handleResize);
  }, [screen, difficulty, theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  // Redraw once the number font has loaded.
  useEffect(() => { document.fonts?.load('700 20px "Atkinson Hyperlegible"').then(() => draw()); }, [screen]);

  useEffect(() => () => {
    if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    for (const id of aiTurnTimeoutsRef.current) clearTimeout(id);
    stopHum(); stopHold();
    window.speechSynthesis?.cancel();
  }, []);

  useEffect(() => {
    try { localStorage.setItem("poolAudioGuide", String(audioGuideOn)); } catch (e) {}
    if (!audioGuideOn) stopHum();
  }, [audioGuideOn]);

  // ── SCREENS ─────────────────────────────────────────────────────────────────
  if (screen === "home") return (
    <GameHome title="Table Pool" lede="Line up your aim, plan your shot, and clear the table. A game of spatial reasoning and patience."
      art={<svg aria-hidden="true" viewBox="0 0 200 130"><g stroke={INK} strokeWidth="4" strokeLinejoin="round"><path d="M6 126 92 66" stroke={INK} strokeWidth="13" /><path d="M6 126 92 66" stroke="#8a5a36" strokeWidth="6" /><circle cx="130" cy="58" r="46" fill={INK} /><circle cx="122" cy="48" r="22" fill={CREAM} /><circle cx="66" cy="106" r="18" fill={CREAM} /></g><text x="122" y="60" textAnchor="middle" fontFamily="Josefin Sans" fontWeight="700" fontSize="34" fill={INK}>8</text></svg>}
      tts={POOL_TTS} steps={["Tap Left or Right to turn your aim", "Choose how hard to hit, then tap Shoot", "Or drag back from the cue ball and let go", "Sink the balls in order, starting with number 1"]}
      startLabel="Start game" onStart={() => { setupTable(difficulty); setScreen("game"); }} onBack={onBack} note="No time limits · No penalties · Aim with buttons or by dragging">
      <Choice name="mode" legend="Game mode" value={mode} onChange={setMode} options={[["solo", "Solo", "Clear the table at your own pace"], ["vsAI", "Against an opponent", "Take turns. Sink the last ball to win"]]} />
      {mode === "vsAI" && <Choice name="opponent" legend="Opponent" value={aiDifficulty} onChange={setAiDifficulty} options={Object.entries(AI_DIFFICULTIES).map(([key, d]) => [key, d.label, d.desc])} />}
      <Choice name="difficulty" legend="Difficulty" value={difficulty} onChange={setDifficulty} options={Object.entries(DIFFICULTIES).map(([key, d]) => [key, d.label, d.desc])} />
      <Choice name="audio" legend="Audio guide" value={audioGuideOn} onChange={setAudioGuideOn} options={[[true, "On", "A tone that rises as you line up a pocket, and spoken updates after each shot"], [false, "Off", "Just the sounds of the table"]]} />
    </GameHome>
  );

  if (screen === "done") return (
    <Feedback gameName="Table Pool" onBack={onBack}>
      {result.winner ? <><h1>{result.winner === "player" ? "You win!" : "Good match!"}</h1><p className="cg-lede">{result.winner === "player" ? "You sank the last ball." : "The opponent sank the last ball this time."}</p></>
        : <><h1>Table cleared!</h1><Stars count={result.stars} /><p className="cg-lede">You cleared {ballCount} balls in {result.shots} shots.</p></>}
    </Feedback>
  );

  const waiting = moving || (mode === "vsAI" && turn !== "player") || targetNum === null;
  const status = moving ? "Rolling..." : statusMsg;
  const hold = steps => ({ onClick: () => clickAim(steps), onPointerDown: () => startHold(steps), onPointerUp: stopHold, onPointerLeave: stopHold, onPointerCancel: stopHold, onContextMenu: e => e.preventDefault() });
  const pickRow = (legend, value, onChange, options) => (
    <div className="pl-pick" role="group" aria-label={legend}><span aria-hidden="true">{legend}</span>{options.map(([key, label]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}</div>
  );
  return (
    <main className="cg pl" data-theme={theme}>
      <GameBar title="Table Pool" stat={[targetNum ? `Sink the ${targetNum} ball` : "All balls sunk", `${shots} ${shots === 1 ? "shot" : "shots"}`]} onBack={onBack}
        readText={`${statusMsg} You are aiming for the ${targetNum} ball. ${sunkNumbers.length} of ${ballCount} balls sunk, in ${shots} shots.`} />
      <div className="pl-area">
        <p className="pl-status" role="status">{status}</p>
        <div className="pl-table">
          {createScene && <canvas ref={sceneCanvasRef} className="pl-scene" aria-hidden="true" />}
          <canvas ref={canvasRef} role="img" aria-label="Pool table" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} />
          <div ref={powerMeterRef} className="pl-meter" aria-hidden="true"><div /></div>
        </div>
        <div className="pl-aim">
          <button type="button" className="cg-btn" aria-disabled={waiting} {...hold(-1)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 19A9 9 0 0 0 5 9M4 3v7h7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>Left</button>
          <button type="button" className="cg-btn cg-btn-main" aria-disabled={waiting} onClick={shootWithButton}>Shoot</button>
          <button type="button" className="cg-btn" aria-disabled={waiting} {...hold(1)}>Right<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 19A9 9 0 0 1 19 9M20 3v7h-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        </div>
        {pickRow("Power", powerKey, setPowerKey, POWERS)}
        <details className="pl-spin"><summary>Spin (optional)</summary>
          {pickRow("After the hit", strikeV, setStrikeV, [["bottom", "Roll back"], ["center", "None"], ["top", "Follow"]])}
          {pickRow("Curve", strikeH, setStrikeH, [["left", "Left"], ["center", "None"], ["right", "Right"]])}
        </details>
        <div className="pl-foot">
          <button type="button" className="cg-btn" onClick={() => setupTable(difficulty)}>Start again</button>
          <button type="button" className="cg-btn" onClick={() => setAudioGuideOn(v => !v)}>Audio guide: {audioGuideOn ? "on" : "off"}</button>
          <ThemeButton theme={theme} onToggle={toggleTheme} />
        </div>
      </div>
    </main>
  );
}
