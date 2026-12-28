// Draws the pool table, balls and cue in 3D, seen from straight above. PoolGame.jsx still runs the game,
// and paints the numbers and aiming lines on a see-through canvas on top.
// Units are the game's own: the table is 200 by 100, x maps to x, the game's y maps to z, and up is y.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const INK = "#1f2a37", CREAM = "#fffdf6", BRICK = "#a63d2a";
const FOV = 24, RAIL_TOP = 6, CUSHION = 3.4, EDGE = 60, POCKET_DEPTH = 16;
const UP = new THREE.Vector3(0, 1, 0);

// A ball's skin: plain colour with a cream band round its middle, so you can see it roll.
// At rest the band is level and forms a pale rim. The cue ball has small red dots instead.
function ballTexture(ball) {
  const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = ball.isCue ? CREAM : ball.color; ctx.fillRect(0, 0, 512, 256);
  if (ball.isCue) { ctx.fillStyle = BRICK; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(64 + i * 128, 128, 15, 0, Math.PI * 2); ctx.fill(); } }
  else { ctx.fillStyle = CREAM; ctx.fillRect(0, 116, 512, 24); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}
// Grey textures that tint the cloth and wood colours, laid over the whole table including its rails.
function tableTexture(W, H, paint) {
  const canvas = document.createElement("canvas"); canvas.width = 1024; canvas.height = 576;
  paint(canvas.getContext("2d"), 1024, 576);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  texture.repeat.set(1 / (W + 2 * EDGE), 1 / (H + 2 * EDGE)); texture.offset.set(EDGE / (W + 2 * EDGE), EDGE / (H + 2 * EDGE));
  return texture;
}
function paintLampGlow(ctx, w, h) {
  const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.4);
  glow.addColorStop(0, "#ffffff"); glow.addColorStop(0.55, "#e6e6e6"); glow.addColorStop(1, "#b4b4b4");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
}
function paintGrain(ctx, w, h) {
  ctx.fillStyle = "#f2f2f2"; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const y = (i * 97.3) % h, x = (i * 211.7) % w;
    ctx.strokeStyle = i % 3 ? "rgba(60,30,10,.16)" : "rgba(255,255,255,.35)"; ctx.lineWidth = 1 + i % 3;
    ctx.beginPath(); ctx.moveTo(x - 220, y); ctx.bezierCurveTo(x - 80, y + 5, x + 80, y - 5, x + 220, y); ctx.stroke();
  }
}

// The playing area joined with its six round pockets, as one outline.
function openingPath(W, H, R) {
  const P = Math.PI, path = new THREE.Path();
  [[0, 0, 0.5, 2], [W / 2, 0, 1, 2], [W, 0, 1, 2.5], [W, H, 1.5, 3], [W / 2, H, 0, 1], [0, H, 0, 1.5]].forEach(([x, y, from, to]) => path.absarc(x, y, R, from * P, to * P, false));
  path.closePath();
  return path;
}
const rectangle = (x0, y0, x1, y1) => new THREE.Shape([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => new THREE.Vector2(...p)));
// Shapes are drawn in the game's x and y; this lays them flat, facing up.
const layFlat = geometry => { geometry.rotateX(Math.PI / 2); return geometry; };

export function createPoolScene(canvas, { width: W, height: H, pockets, ballR: R }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 10, 2000);
  const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose(); room.dispose?.();

  const hemi = new THREE.HemisphereLight("#ffffff", "#6a5a48", 1.35), lamp = new THREE.DirectionalLight("#fff6e6", 2.7);
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.0005; lamp.shadow.normalBias = 0.15; lamp.shadow.radius = 4;
  Object.assign(lamp.shadow.camera, { left: -125, right: 125, top: 125, bottom: -125, near: 10, far: 400 });
  lamp.target.position.set(W / 2, 0, H / 2);
  scene.add(hemi, lamp, lamp.target);

  const material = (color, roughness = 0.9, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide, ...extra });
  const cloth = material("#ffffff", 1, { map: tableTexture(W, H, paintLampGlow) }), cushion = material("#ffffff", 1), wood = material("#ffffff", 0.7, { map: tableTexture(W, H, paintGrain) }), hole = new THREE.MeshBasicMaterial({ color: "#0d1218", side: THREE.DoubleSide });
  const pale = new THREE.MeshBasicMaterial({ color: CREAM, side: THREE.DoubleSide }), ink = new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide });
  const outline = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

  // The table is rebuilt when the pocket size changes with the difficulty.
  const table = new THREE.Group(); scene.add(table);
  let builtFor = null;
  function build(pocketR) {
    if (builtFor === pocketR) return;
    builtFor = pocketR;
    table.children.forEach(m => m.geometry.dispose()); table.clear();
    const add = (geometry, mat, y = 0, shadow = false) => { const m = new THREE.Mesh(geometry, mat); m.position.y = y; m.receiveShadow = true; m.castShadow = shadow; table.add(m); return m; };
    const bed = rectangle(-EDGE, -EDGE, W + EDGE, H + EDGE);
    for (const p of pockets) bed.holes.push(new THREE.Path().absarc(p.x, p.y, pocketR, 0, Math.PI * 2));
    add(layFlat(new THREE.ShapeGeometry(bed, 32)), cloth);
    const rail = rectangle(-EDGE, -EDGE, W + EDGE, H + EDGE);
    rail.holes.push(openingPath(W, H, pocketR));
    add(layFlat(new THREE.ExtrudeGeometry(rail, { depth: RAIL_TOP, bevelEnabled: false, curveSegments: 24 })), [wood, cushion], RAIL_TOP, true);
    const gap = pocketR + 0.6, slant = 2.2;
    const strip = (points) => {
      add(layFlat(new THREE.ShapeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p))))), cushion, RAIL_TOP + 0.15);
      add(layFlat(new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x < 0 ? x - 0.7 : x > W ? x + 0.7 : x, y < 0 ? y - 0.7 : y > H ? y + 0.7 : y))))), ink, RAIL_TOP + 0.08);
    };
    for (const [y, out] of [[0, -CUSHION], [H, H + CUSHION]]) for (const [a, b] of [[gap, W / 2 - gap], [W / 2 + gap, W - gap]]) strip([[a, y], [b, y], [b + (b < W / 2 ? 0 : slant), out], [a - (a > W / 2 ? 0 : slant), out]]);
    for (const [x, out] of [[0, -CUSHION], [W, W + CUSHION]]) strip([[x, gap], [x, H - gap], [out, H - gap + slant], [out, gap - slant]]);
    for (const p of pockets) {
      add(new THREE.CylinderGeometry(pocketR, pocketR * 0.9, POCKET_DEPTH, 40, 1, true).translate(p.x, -POCKET_DEPTH / 2, p.y), hole);
      add(new THREE.CircleGeometry(pocketR, 40).rotateX(-Math.PI / 2).translate(p.x, -POCKET_DEPTH, p.y), hole);
      add(new THREE.RingGeometry(pocketR - 0.2, pocketR + 1.1, 48).rotateX(-Math.PI / 2).translate(p.x, RAIL_TOP + 0.3, p.y), pale);
    }
    // Sights along the rail, for judging angles
    const sight = (x, y) => add(new THREE.CircleGeometry(0.95, 4).rotateX(-Math.PI / 2).translate(x, RAIL_TOP + 0.2, y), pale);
    for (const x of [25, 50, 75, 125, 150, 175]) { sight(x, -8); sight(x, H + 8); }
    for (const y of [25, 50, 75]) { sight(-8, y); sight(W + 8, y); }
  }

  const ballGeometry = new THREE.SphereGeometry(R * 0.95, 40, 28), hullGeometry = new THREE.SphereGeometry(R * 1.02, 32, 20);
  const meshes = new Map(); // by ball id: { group, body, x, y }
  function meshFor(ball) {
    let m = meshes.get(ball.id);
    if (!m) {
      const group = new THREE.Group(), body = new THREE.Mesh(ballGeometry, material("#ffffff", 0.18, { map: ballTexture(ball), envMap: reflections, envMapIntensity: 0.45, side: THREE.FrontSide }));
      body.castShadow = true; group.add(body, new THREE.Mesh(hullGeometry, outline)); scene.add(group);
      m = { group, body, x: ball.x, y: ball.y }; meshes.set(ball.id, m);
    }
    return m;
  }
  function removeMesh(id) { const m = meshes.get(id); scene.remove(m.group); m.body.material.map.dispose(); m.body.material.dispose(); meshes.delete(id); }

  const turn = new THREE.Quaternion(), axis = new THREE.Vector3(), pole = new THREE.Vector3(), still = new THREE.Quaternion();
  function placeBall(ball, height, speed) {
    const m = meshFor(ball), dx = ball.x - m.x, dy = ball.y - m.y, dist = Math.hypot(dx, dy);
    if (dist > 0 && dist < 25) m.body.quaternion.premultiply(turn.setFromAxisAngle(axis.set(dy / dist, 0, -dx / dist), dist / R));
    // As it slows, the ball eases round until its band is level again.
    if (speed < 14) {
      pole.set(0, 1, 0).applyQuaternion(m.body.quaternion);
      turn.setFromUnitVectors(pole, axis.set(0, pole.y < 0 ? -1 : 1, 0));
      m.body.quaternion.premultiply(speed === 0 ? turn : turn.slerpQuaternions(still, turn, 0.1)).normalize();
    }
    m.x = ball.x; m.y = ball.y;
    m.group.position.set(ball.x, height, ball.y);
  }

  // The cue: tip at the origin, stretching away along +z.
  const cue = new THREE.Group();
  const section = (r0, r1, from, to, mat) => { const g = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, to - from, 20).rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2), mat); g.castShadow = true; cue.add(g); };
  section(0.85, 0.85, 0, 1.2, material("#2f6f95", 0.9)); section(0.9, 0.95, 1.2, 4, material(CREAM, 0.5));
  section(0.95, 1.6, 4, 70, material("#e2b77c", 0.45)); section(1.6, 1.7, 70, 73, material(CREAM, 0.5)); section(1.7, 2.1, 73, 130, material("#6b2f22", 0.4));
  cue.add(new THREE.Mesh(new THREE.CylinderGeometry(2.45, 1.25, 130.6, 20, 1).rotateX(Math.PI / 2).translate(0, 0, 65), outline));
  scene.add(cue);

  return {
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false);
    },
    // `unit` is screen pixels per game unit, so this lines up exactly with the canvas on top.
    render({ balls, drops, stick, pocketR, unit, upright, colors }) {
      build(pocketR);
      cloth.color.set(colors.felt); cushion.color.set(colors.felt).multiplyScalar(1.15); wood.color.set(colors.wood);
      const w = canvas.clientWidth, h = canvas.clientHeight, away = h / unit / 2 / Math.tan(FOV / 2 * Math.PI / 180);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      camera.position.set(W / 2, R + away, H / 2); camera.up.set(upright ? -1 : 0, 0, upright ? 0 : -1); camera.lookAt(W / 2, 0, H / 2);
      // The light always comes from the top left of the screen.
      if (upright) lamp.position.set(W / 2 - 95, 150, H / 2 + 75); else lamp.position.set(W / 2 - 75, 150, H / 2 - 95);

      const shown = new Set();
      for (const b of balls) { shown.add(b.id); placeBall(b, R, Math.hypot(b.vx, b.vy)); }
      for (const d of drops) { if (shown.has(d.id)) continue; shown.add(d.id); placeBall(d, R - (POCKET_DEPTH + R) * d.t * d.t, 99); }
      for (const id of [...meshes.keys()]) if (!shown.has(id)) removeMesh(id);

      cue.visible = !!stick;
      if (stick) {
        cue.position.set(stick.x - stick.dirX * (R + stick.gap), R + 0.6, stick.y - stick.dirY * (R + stick.gap));
        cue.rotation.set(0, 0, 0); cue.quaternion.setFromAxisAngle(UP, Math.atan2(-stick.dirX, -stick.dirY));
        cue.rotateX(-0.1); // butt end raised, to clear the rail
      }
      renderer.render(scene, camera);
    },
    dispose() {
      for (const id of [...meshes.keys()]) removeMesh(id);
      scene.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); } });
      ballGeometry.dispose(); hullGeometry.dispose(); reflections.dispose(); lamp.shadow.map?.dispose(); renderer.dispose();
    },
  };
}
