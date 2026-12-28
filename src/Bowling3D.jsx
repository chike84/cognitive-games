// The Bowling game, drawn in 3D. Devices that can't show 3D get the flat version in BowlingGame.jsx instead (see App.jsx).
import { useState, useEffect, useRef } from "react";
import { postToAirtable, speakText, detectPlatform } from "./shared.jsx";
import { useTheme, ThemeButton, GameBar, GameHome, Feedback, Stars } from "./ui.jsx";
import BowlingGame, { BOWL_BYE, Scoreboard, computeScores, isFrameOver, isFirstBall, needsFreshRack, starsFor, PIN_SHAPE, playRelease, playPinHit, playStrike, playGutter } from "./BowlingGame.jsx";
import { loadPhysics, createRoll, AIM_STEP, MAX_AIM_STEPS } from "./bowling3d/world.js";
import { createScene } from "./bowling3d/scene.js";
import "./bowling.css";

const ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const FULL_PULL = 110, MIN_PULL = 14, MAX_DRAG_DEGREES = 14;
const PLAYBACK = 0.6; // a touch slower than real life, so the pins are easy to follow
const TTS = `Welcome to Bowling. An arrow shows where the ball is heading. Tap Left and Right to turn the arrow, then tap Roll. Or drag back from the ball and let go. Knock down as many of the ten pins as you can. You get two rolls per frame, unless you strike on the first. Ten frames make a full game, and the tenth frame gives you bonus rolls if you strike or spare. If you'd rather the view didn't move, tap the Camera button to keep it still. No clock, no penalty for a gutter ball — take all the time you need. Tap Start Game when you're ready.`;
const emptyFrames = () => Array.from({ length: 10 }, () => []);
const speedFor = power => 3.6 + 2.4 * power; // metres per second

export default function Bowling3D({ onBack }) {
  const [screen, setScreen] = useState("home");
  const [frames, setFrames] = useState(emptyFrames);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(true);
  const [sign, setSign] = useState(null);
  const [failed, setFailed] = useState(false);
  const [cameraMoves, setCameraMoves] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [theme, toggleTheme] = useTheme();
  const canvasRef = useRef(null), sceneRef = useRef(null), cameraMovesRef = useRef(cameraMoves);
  const game = useRef(null); // everything that changes during play without needing a redraw of the page
  cameraMovesRef.current = cameraMoves;

  const draw = () => sceneRef.current?.render();
  function showAim(degrees = game.current.step * AIM_STEP, power = 0.9) { sceneRef.current.aim(degrees, Math.min(1, power / 0.9)); draw(); }
  function stopRoll() {
    const g = game.current; if (!g) return;
    cancelAnimationFrame(g.raf); clearTimeout(g.timer); clearTimeout(g.byeTimer); g.roll?.free(); g.roll = null;
  }
  function prepare(standing) {
    const g = game.current;
    Object.assign(g, { standing, step: 0, drag: null, rolling: false });
    sceneRef.current.rack(standing); setSign(null); setBusy(false); showAim();
  }
  function newGame() {
    stopRoll();
    game.current = { frames: emptyFrames(), frame: 0, rolls: 0, startedAt: Date.now(), raf: 0, timer: 0, byeTimer: 0, roll: null };
    setFrames(game.current.frames); setCurrentFrame(0);
    setStatus("Aim with Left and Right, then tap Roll.");
    prepare(ALL);
  }

  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  useEffect(() => {
    if (screen !== "game") return;
    let live = true, observer;
    setBusy(true); setStatus("Setting up the lane...");
    loadPhysics().then(() => {
      if (!live) return;
      const scene = createScene(canvasRef.current);
      sceneRef.current = scene;
      paint(); scene.resize();
      observer = new ResizeObserver(() => { scene.resize(); scene.render(); });
      observer.observe(canvasRef.current);
      canvasRef.current.addEventListener("webglcontextrestored", draw); // phones can drop the picture while the app is in the background
      newGame();
    }).catch(error => { console.error("3D lane:", error); if (live) setFailed(true); });
    return () => { live = false; observer?.disconnect(); stopRoll(); sceneRef.current?.dispose(); sceneRef.current = null; };
  }, [screen]);
  function paint() {
    const css = getComputedStyle(canvasRef.current), get = name => css.getPropertyValue(name).trim();
    sceneRef.current.setColors({ wall: get("--wall"), rays: get("--rays"), floor: get("--floor"), lane: get("--lane"), boards: get("--boards") }, theme === "dark");
  }
  useEffect(() => { if (sceneRef.current) { paint(); draw(); } }, [theme]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  function throwBall(degrees, power) {
    const g = game.current;
    g.rolling = true; g.roll = createRoll(g.standing);
    g.roll.throwBall(degrees + (Math.random() - 0.5) * 0.2, speedFor(power));
    sceneRef.current.aim(null); setBusy(true); setStatus("Rolling..."); playRelease(power);
    let last = null;
    const tick = now => {
      const seconds = last === null ? 0 : Math.min((now - last) / 1000, 0.05); last = now;
      if (g.roll.advance(seconds * PLAYBACK)) playPinHit();
      sceneRef.current.follow(g.roll, seconds, cameraMovesRef.current); draw();
      if (g.roll.isFinished()) finishRoll(); else g.raf = requestAnimationFrame(tick);
    };
    g.raf = requestAnimationFrame(tick);
  }
  function finishRoll() {
    const g = game.current, { gutter, standing } = g.roll.result();
    g.roll.free(); g.roll = null;
    const down = g.standing.length - standing.length;
    g.frames = g.frames.map((f, i) => i === g.frame ? [...f, down] : f);
    g.rolls += 1; setFrames(g.frames);
    const rolls = g.frames[g.frame], over = isFrameOver(g.frame, rolls);
    const first = isFirstBall(rolls.slice(0, -1)), cleared = needsFreshRack(rolls) && down > 0;
    let title = null, message = `${down} pin${down === 1 ? "" : "s"} down.`;
    if (gutter && !down) { message = "Gutter ball, no pins this time. Line up your next roll."; playGutter(); }
    else if (first && down === 10) { title = "Strike!"; message = "Strike! All ten pins down!"; playStrike(); }
    else if (!first && cleared) { title = "Spare!"; message = "Spare! You cleared the rest of the pins."; }
    setSign(title);
    if (over && g.frame === 9) {
      const finalScore = computeScores(g.frames)[9]?.cumulative ?? 0;
      postToAirtable("Bowling", {
        Date: new Date().toLocaleDateString(), Time: new Date().toLocaleTimeString(), Game: "Bowling", Type: "session",
        Score: starsFor(finalScore), Total: 3, "Duration (s)": Math.round((Date.now() - g.startedAt) / 1000), "Final Score": finalScore, Rolls: g.rolls,
        "Ease Rating": "—", "Enjoy Rating": "—", Platform: detectPlatform(),
      });
      setStatus(`${title ? title + " " : ""}Game over. Your final score is ${finalScore}.`);
      g.byeTimer = setTimeout(() => speakText(BOWL_BYE, null, null), 1600);
      g.timer = setTimeout(() => setScreen("done"), 2400);
      return;
    }
    setStatus(message);
    g.timer = setTimeout(() => {
      if (over) { g.frame += 1; setCurrentFrame(g.frame); }
      prepare(over || needsFreshRack(rolls) ? ALL : standing);
    }, title ? 1800 : 1100);
  }

  const canAim = () => sceneRef.current && game.current && !game.current.rolling;
  function nudge(by) {
    if (!canAim()) return;
    const g = game.current, n = Math.max(-MAX_AIM_STEPS, Math.min(MAX_AIM_STEPS, g.step + by)), steps = Math.abs(n), atEdge = n === g.step;
    g.step = n;
    setStatus(n === 0 ? "Aiming straight ahead." : `Aiming ${steps} step${steps === 1 ? "" : "s"} ${n < 0 ? "left" : "right"}.${atEdge ? " That's as far as it goes." : ""}`);
    showAim();
  }
  const rollWithButton = () => { if (canAim()) throwBall(game.current.step * AIM_STEP, 0.7 + Math.random() * 0.2); };

  // Dragging works like a slingshot: the arrow points straight away from the finger.
  function drag(e) {
    const rect = canvasRef.current.getBoundingClientRect(), from = sceneRef.current.ballOnScreen();
    const x = e.clientX - rect.left - from.x, y = e.clientY - rect.top - from.y, down = Math.max(y, 1), up = canvasRef.current.clientHeight * 0.3;
    const degrees = Math.max(-MAX_DRAG_DEGREES, Math.min(MAX_DRAG_DEGREES, sceneRef.current.degreesTo(from.x - Math.max(-4, Math.min(4, x / down)) * up, from.y - up)));
    const pull = Math.hypot(x, y);
    Object.assign(game.current.drag, { degrees, pull, power: Math.min(1, pull / FULL_PULL) });
    showAim(degrees, game.current.drag.power);
  }
  const mine = e => game.current?.drag?.id === e.pointerId;
  const pointerDown = e => { if (!canAim() || game.current.drag) return; canvasRef.current.setPointerCapture(e.pointerId); game.current.drag = { id: e.pointerId }; drag(e); };
  const pointerMove = e => { if (mine(e)) drag(e); };
  const pointerUp = e => { if (!mine(e)) return; const d = game.current.drag; game.current.drag = null; if (d.pull < MIN_PULL) showAim(); else throwBall(d.degrees, d.power); };
  const pointerCancel = e => { if (mine(e)) { game.current.drag = null; showAim(); } };

  const scores = computeScores(frames), total = scores.filter(Boolean).pop()?.cumulative ?? 0;
  if (failed) return <BowlingGame onBack={onBack} />;
  if (screen === "home") return (
    <GameHome title="Bowling" lede="Line up your aim, roll the ball, and knock down all ten pins. A classic game of aim and focus."
      art={<svg aria-hidden="true" viewBox="0 0 200 130"><g stroke="#1f2a37" strokeWidth="4" strokeLinejoin="round">{[[112, 104], [168, 104], [140, 122]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}><path d={PIN_SHAPE} fill="#fffdf6" /><path d="M-11-74h22M-11-64h22" stroke="#a63d2a" strokeWidth="6" /></g>)}<circle cx="52" cy="84" r="38" fill="#1d4e66" /></g></svg>}
      tts={TTS} steps={["Tap Left or Right to aim, then tap Roll", "Or drag back from the ball and let go. Further means faster", "You get two rolls per frame, unless you strike on the first", "Ten frames make a game. Strikes and spares earn bonus points", "Tap Camera if you'd rather the view stayed still"]}
      startLabel="Start game" onStart={() => setScreen("game")} onBack={onBack} note="No time limits · No penalties · 10 frames per game" />
  );
  if (screen === "done") return (
    <Feedback gameName="Bowling" onBack={onBack}>
      <h1>Game finished</h1><Stars count={starsFor(total)} /><p className="cg-lede">Your final score is <strong>{total}</strong>.</p>
    </Feedback>
  );
  const arrow = d => <svg aria-hidden="true" viewBox="0 0 24 24"><path d={d} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return (
    <main className="cg bw" data-theme={theme}>
      <GameBar title="Bowling" stat={[`Frame ${currentFrame + 1} of 10`, `Score ${total}`]} onBack={onBack} readText={`${status} You are on frame ${currentFrame + 1} of 10, with a score of ${total}.`} />
      <Scoreboard frames={frames} scores={scores} currentFrame={currentFrame} />
      <div className="bw-lane">
        <canvas ref={canvasRef} role="img" aria-label="Bowling lane in 3D" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerCancel} />
        {sign && <div className="bw-sign" style={{ top: "80%" }} aria-hidden="true">{sign}</div>}
      </div>
      <div className="bw-controls">
        <p role="status">{status}</p>
        <div className="bw-buttons">
          <button type="button" className="cg-btn" aria-disabled={busy} onClick={() => nudge(-1)}>{arrow("M20 12H5M11 5l-7 7 7 7")}Left</button>
          <button type="button" className="cg-btn cg-btn-main" aria-disabled={busy} onClick={rollWithButton}>Roll</button>
          <button type="button" className="cg-btn" aria-disabled={busy} onClick={() => nudge(1)}>Right{arrow("M4 12h15M13 5l7 7-7 7")}</button>
        </div>
        <div className="cg-row">
          <button type="button" className="cg-btn" onClick={() => { if (sceneRef.current) newGame(); }}>Start again</button>
          <button type="button" className="cg-btn" onClick={() => setCameraMoves(on => !on)}>{cameraMoves ? "Camera: follows ball" : "Camera: stays still"}</button>
          <ThemeButton theme={theme} onToggle={toggleTheme} />
        </div>
      </div>
    </main>
  );
}
