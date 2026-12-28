// Draws the 3D bowling lane. Nothing here affects scoring; world.js decides what falls.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { LANE_HALF, GUTTER_W, GUTTER_DEPTH, BALL_R, HEAD_PIN_Z, DECK_END, PIT_END, PIN_PROFILE, PIN_SPOTS } from "./world.js";

const INK = "#1f2a37", NAVY = "#1d4e66", BRICK = "#a63d2a", CREAM = "#fffdf6";
const NEAR = 1, WALL_X = LANE_HALF + GUTTER_W;
const CAMERA = { up: 1.25, back: 2.75, lookAhead: 4.5, stopZ: HEAD_PIN_Z + 0.45 };

function canvasTexture(w, h, paint) {
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  paint(canvas.getContext("2d"), w, h);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}
const paintLane = colors => (ctx, w, h) => {
  ctx.fillStyle = colors.lane; ctx.fillRect(0, 0, w, h);
  const boards = 12, length = NEAR - DECK_END, yAt = z => (z - DECK_END) / length * h;
  for (let i = 0; i < boards; i++) { ctx.fillStyle = i % 2 ? "rgba(255,240,205,.14)" : "rgba(90,45,10,.07)"; ctx.fillRect(i * w / boards, 0, w / boards, h); }
  ctx.fillStyle = colors.boards;
  for (let i = 1; i < boards; i++) ctx.fillRect(i * w / boards - 1.5, 0, 3, h);
  ctx.fillStyle = BRICK;
  for (const i of [-2, -1, 0, 1, 2]) {
    const x = w / 2 + i * w * 0.18, y = yAt(-1.35 + Math.abs(i) * 0.12);
    ctx.beginPath(); ctx.moveTo(x, y - 50); ctx.lineTo(x + 17, y); ctx.lineTo(x - 17, y); ctx.fill();
  }
  ctx.fillStyle = INK; ctx.fillRect(0, yAt(0.2), w, 12);
};
const paintMural = colors => (ctx, w, h) => {
  ctx.fillStyle = colors.wall; ctx.fillRect(0, 0, w, h); ctx.fillStyle = colors.rays;
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * (1 + i / 12), R = w * 2;
    ctx.beginPath(); ctx.moveTo(w / 2, h); ctx.lineTo(w / 2 + Math.cos(a) * R, h + Math.sin(a) * R); ctx.lineTo(w / 2 + Math.cos(a + Math.PI / 24) * R, h + Math.sin(a + Math.PI / 24) * R); ctx.fill();
  }
};

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
  const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
  const reflections = pmrem.fromScene(room, 0.04).texture; // for the ball and pins only, so the lane keeps its true colour
  pmrem.dispose(); room.dispose?.();

  const hemi = new THREE.HemisphereLight("#ffffff", "#8a6a4a", 1);
  const sun = new THREE.DirectionalLight("#fff4e0", 2);
  sun.position.set(-1.6, 5, -1.2); sun.target.position.set(0, 0, -2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.01; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -1.4, right: 1.4, top: 4, bottom: -4, near: 1, far: 9 });
  scene.add(hemi, sun, sun.target);

  const material = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const add = (geometry, mat, x, y, z, receive = true) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.receiveShadow = receive; scene.add(m); return m; };
  const flat = (w, l) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2);
  const mid = (NEAR + DECK_END) / 2, length = NEAR - DECK_END;

  const laneMat = material("#ffffff", 0.38), muralMat = new THREE.MeshBasicMaterial(), floorMat = material(NAVY), dark = material("#0c1620", 1), gutterMat = material("#4c5a63", 0.6), ink = material(INK);
  add(flat(LANE_HALF * 2, length), laneMat, 0, 0, mid);
  add(new THREE.PlaneGeometry(16, 3.4), muralMat, 0, 0.62 + 1.7, PIT_END, false);
  add(new THREE.PlaneGeometry(16, 1.4), dark, 0, -0.08, PIT_END + 0.001, false);
  add(flat(WALL_X * 2, DECK_END - PIT_END), dark, 0, -0.5, (DECK_END + PIT_END) / 2, false);
  add(new THREE.BoxGeometry(16, 0.05, 0.05), ink, 0, 0.62, PIT_END + 0.03, false);
  for (const side of [-1, 1]) {
    add(flat(GUTTER_W, length), gutterMat, side * (LANE_HALF + GUTTER_W / 2), -GUTTER_DEPTH, mid);
    add(new THREE.BoxGeometry(0.02, GUTTER_DEPTH, length), ink, side * (LANE_HALF + 0.008), -GUTTER_DEPTH / 2 - 0.001, mid);
    add(new THREE.BoxGeometry(0.06, 0.14, length), ink, side * (WALL_X + 0.03), -0.05, mid);
    add(flat(4, length + 1), floorMat, side * (WALL_X + 2.06), 0, mid - 0.5);
    add(new THREE.BoxGeometry(0.1, 0.55, DECK_END - PIT_END + 1.1), floorMat, side * (WALL_X + 0.06), 0.27, (DECK_END + PIT_END) / 2 + 0.55);
  }

  // Pins and ball get a dark outline: a slightly larger copy, drawn inside out.
  const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const lathe = grow => new THREE.LatheGeometry([[0, 0], ...PIN_PROFILE].map(([r, y], i, all) => new THREE.Vector2(Math.max(0, r + (i > 0 && i < all.length - 1 ? grow : 0)), y + (i > 10 ? grow : i < 2 ? -grow * 0.2 : 0))), 28);
  const pinGeo = lathe(0), pinOutline = lathe(0.0075);
  const pinMat = material(CREAM, 0.3, { envMap: reflections, envMapIntensity: 0.18 }), bandMat = material(BRICK, 0.5);
  const band = (y, r) => new THREE.CylinderGeometry(r, r + 0.003, 0.018, 28, 1, true).translate(0, y, 0);
  const bands = [band(0.225, 0.0345), band(0.268, 0.0275)];
  const pins = PIN_SPOTS.map(() => {
    const group = new THREE.Group(), body = new THREE.Mesh(pinGeo, pinMat);
    body.castShadow = body.receiveShadow = true;
    group.add(body, new THREE.Mesh(pinOutline, outlineMat), ...bands.map(g => new THREE.Mesh(g, bandMat)));
    scene.add(group); return group;
  });

  const ball = new THREE.Group(), ballBody = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 48, 32), material(NAVY, 0.16, { envMap: reflections, envMapIntensity: 0.5 }));
  ballBody.castShadow = true;
  ball.add(ballBody, new THREE.Mesh(new THREE.SphereGeometry(BALL_R + 0.005, 40, 24), outlineMat));
  for (const [x, y] of [[-0.02, 0.055], [0.024, 0.06], [0.004, 0.012]]) {
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 20), new THREE.MeshBasicMaterial({ color: "#0c1620" }));
    const at = new THREE.Vector3(x, y, Math.sqrt(BALL_R ** 2 - x * x - y * y)).multiplyScalar(1.004);
    hole.position.copy(at); hole.lookAt(at.clone().multiplyScalar(2)); ball.add(hole);
  }
  ball.rotation.x = -0.45;
  const restTurn = ball.quaternion.clone();
  scene.add(ball);

  // Aim arrow: navy dashes and head on a white backing, lying on the lane and pointing away from the bowler.
  const arrow = new THREE.Group(), white = new THREE.MeshBasicMaterial({ color: "#ffffff" }), navy = new THREE.MeshBasicMaterial({ color: "#163f54" });
  const head = grow => { const s = new THREE.Shape(); s.moveTo(0, 0.4 + grow * 2.6); s.lineTo(0.145 + grow * 1.5, -grow); s.lineTo(-0.145 - grow * 1.5, -grow); s.closePath(); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
  const shaft = new THREE.Mesh(flat(0.115, 1), white), headBack = new THREE.Mesh(head(0.028), white), headTop = new THREE.Mesh(head(0), navy);
  const dashes = Array.from({ length: 12 }, () => new THREE.Mesh(flat(0.06, 0.16), navy));
  shaft.position.y = headBack.position.y = 0.006; headTop.position.y = 0.01; dashes.forEach(d => { d.position.y = 0.01; });
  arrow.add(shaft, headBack, headTop, ...dashes); scene.add(arrow);

  const look = new THREE.Vector3(), raycaster = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function aimCamera(z) {
    camera.position.set(0, CAMERA.up, z + CAMERA.back);
    camera.lookAt(look.set(0, 0.12, Math.max(z + CAMERA.back - CAMERA.lookAhead, HEAD_PIN_Z - 0.4)));
    camera.updateMatrixWorld();
  }
  let cameraZ = 0;
  aimCamera(0);

  const api = {
    render: () => renderer.render(scene, camera),
    resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const half = Math.tan(THREE.MathUtils.degToRad(11.8));
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(camera.aspect < 1 ? half / camera.aspect : half));
      camera.updateProjectionMatrix();
    },
    setColors(colors, isDark) {
      laneMat.map?.dispose(); muralMat.map?.dispose();
      laneMat.map = canvasTexture(512, 2048, paintLane(colors)); muralMat.map = canvasTexture(1820, 387, paintMural(colors));
      laneMat.needsUpdate = muralMat.needsUpdate = true;
      floorMat.color.set(colors.floor); scene.background = new THREE.Color(colors.floor);
      hemi.intensity = isDark ? 0.9 : 1.15; sun.intensity = isDark ? 1.6 : 1.9;
    },
    // Shows the pins standing on `spots`, with the ball back at the start.
    rack(spots) {
      pins.forEach((pin, i) => { pin.visible = spots.includes(i); pin.position.set(PIN_SPOTS[i].x, 0, PIN_SPOTS[i].z); pin.quaternion.identity(); });
      ball.position.set(0, BALL_R, 0); ball.quaternion.copy(restTurn);
      cameraZ = 0; aimCamera(0);
    },
    follow(roll, seconds, moveCamera) {
      const p = roll.ball.translation(), q = roll.ball.rotation();
      ball.position.set(p.x, p.y, p.z); ball.quaternion.set(q.x, q.y, q.z, q.w).multiply(restTurn);
      for (const { spot, body } of roll.pins) { const a = body.translation(), b = body.rotation(); pins[spot].position.set(a.x, a.y, a.z); pins[spot].quaternion.set(b.x, b.y, b.z, b.w); }
      if (moveCamera) { cameraZ += (Math.max(Math.min(p.z, 0), CAMERA.stopZ) - cameraZ) * (1 - Math.exp(-3.2 * seconds)); aimCamera(cameraZ); }
    },
    // degrees: 0 is straight ahead, positive is right. reach: 0 to 1.
    aim(degrees, reach) {
      arrow.visible = degrees !== null; if (degrees === null) return;
      arrow.rotation.y = -degrees * Math.PI / 180;
      const start = -0.16, tip = -(0.95 + 1.45 * reach), len = -(tip - start);
      shaft.scale.z = len; shaft.position.z = (start + tip) / 2; headBack.position.z = headTop.position.z = tip;
      dashes.forEach((d, i) => { const z = start - 0.14 - i * 0.26; d.visible = z > tip + 0.1; d.position.z = z; });
    },
    ballOnScreen() { const v = new THREE.Vector3(0, BALL_R, 0).project(camera); return { x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight }; },
    // Angle from the ball to the spot on the lane under a point on the screen.
    degreesTo(x, y) {
      raycaster.setFromCamera(new THREE.Vector2(x / canvas.clientWidth * 2 - 1, 1 - y / canvas.clientHeight * 2), camera);
      const hit = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
      return hit ? Math.atan2(hit.x, -hit.z) * 180 / Math.PI : 0;
    },
    dispose() {
      scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
      reflections.dispose(); sun.shadow.map?.dispose(); renderer.dispose();
    },
  };
  return api;
}
