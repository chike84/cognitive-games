// Physics for the 3D bowling test. Metres and seconds: x is right, y is up, and the ball rolls towards -z.
import RAPIER from "@dimforge/rapier3d-compat";

export const LANE_HALF = 0.62, GUTTER_W = 0.26, GUTTER_DEPTH = 0.1;
export const BALL_R = 0.115;
export const HEAD_PIN_Z = -3.4, DECK_END = -4.45, PIT_END = -5.25;
// Slightly tighter than a real rack, so strikes are about as hard as in the regular Bowling game.
const PIN_GAP = 0.285, ROW_GAP = PIN_GAP * Math.sqrt(3) / 2;
export const AIM_STEP = 1, MAX_AIM_STEPS = 10;
const STEP = 1 / 120, MAX_ROLL_TIME = 7, SETTLE_TIME = 2.6;

// Outline of a pin as [radius, height], used for both the drawing and the collision shape.
export const PIN_PROFILE = [[0.03, 0], [0.036, 0.012], [0.05, 0.06], [0.0605, 0.114], [0.058, 0.15], [0.045, 0.195], [0.029, 0.235], [0.0245, 0.262], [0.027, 0.29], [0.0325, 0.32], [0.0325, 0.345], [0.026, 0.368], [0.012, 0.38], [0, 0.381]];
const PIN_COM = 0.147;

export const PIN_SPOTS = [];
for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) PIN_SPOTS.push({ x: (i - row / 2) * PIN_GAP, z: HEAD_PIN_Z - row * ROW_GAP });

let ready;
export const loadPhysics = () => (ready ||= RAPIER.init());

const ring = (points, sides = 12) => new Float32Array(points.flatMap(([r, y]) => Array.from({ length: sides }, (_, i) => [r * Math.cos(i / sides * 2 * Math.PI), y, r * Math.sin(i / sides * 2 * Math.PI)]).flat()));
const PIN_BODY = ring([[0.03, 0], [0.05, 0.06], [0.0605, 0.114], [0.058, 0.15], [0.029, 0.235]]);
const PIN_HEAD = ring([[0.0245, 0.235], [0.0325, 0.32], [0.0325, 0.345], [0.012, 0.38]]);

// `standing` lists the spots (0-9) that still have a pin.
export function createRoll(standing, tuning = {}) {
  const T = { pinFriction: 0.35, pinBounce: 0.45, ballMass: 6.2, ...tuning };
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  world.integrationParameters.lengthUnit = 0.2;
  const box = (x, y, z, hx, hy, hz, friction = 0.2, bounce = 0.2) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction).setRestitution(bounce));
  const laneMid = (1 + DECK_END) / 2, laneHalf = (1 - DECK_END) / 2, wallX = LANE_HALF + GUTTER_W;
  box(0, -0.2, laneMid, LANE_HALF, 0.2, laneHalf);
  for (const side of [-1, 1]) {
    box(side * (LANE_HALF + GUTTER_W / 2), -GUTTER_DEPTH - 0.1, laneMid, GUTTER_W / 2, 0.1, laneHalf);
    box(side * (wallX + 0.1), 0.2, laneMid, 0.1, 0.5, laneHalf, 0.2, 0.4);
    box(side * (wallX + 0.1), 0, (DECK_END + PIT_END) / 2, 0.1, 1, (DECK_END - PIT_END) / 2 + 0.1, 0.4, 0.1);
  }
  box(0, -0.6, (DECK_END + PIT_END) / 2, wallX, 0.1, (DECK_END - PIT_END) / 2, 0.9, 0);
  box(0, 0.4, PIT_END - 0.1, wallX + 0.2, 1.2, 0.1, 0.9, 0);

  const ball = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, BALL_R, 0).setCcdEnabled(true));
  world.createCollider(RAPIER.ColliderDesc.ball(BALL_R).setMass(T.ballMass).setFriction(0.12).setRestitution(0.1), ball);

  const pins = standing.map(spot => {
    const { x, z } = PIN_SPOTS[spot];
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, 0.0005, z).setCcdEnabled(true).setAngularDamping(0.25));
    // The colliders carry almost no mass of their own, so the pin's real weight and balance point can be set directly.
    for (const hull of [PIN_BODY, PIN_HEAD]) world.createCollider(RAPIER.ColliderDesc.convexHull(hull).setMass(0.0001).setFriction(T.pinFriction).setRestitution(T.pinBounce), body);
    body.setAdditionalMassProperties(1.55, { x: 0, y: PIN_COM, z: 0 }, { x: 0.0135, y: 0.0022, z: 0.0135 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    return { spot, body, hit: false };
  });

  let time = 0, spare = 0, doneAt = null, gutter = false, finished = false;
  const tiltOf = body => { const q = body.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z); }; // 1 is upright, 0 is lying down
  const isDown = ({ body }) => { const p = body.translation(); return p.y < -0.03 || p.z < DECK_END || tiltOf(body) < 0.8; };

  function throwBall(degrees, speed) {
    const a = degrees * Math.PI / 180, vx = Math.sin(a) * speed, vz = -Math.cos(a) * speed;
    ball.setLinvel({ x: vx, y: 0, z: vz }, true);
    ball.setAngvel({ x: vz / BALL_R, y: 0, z: -vx / BALL_R }, true);
  }
  // Moves the simulation on and returns how many pins were hit for the first time.
  function advance(seconds) {
    let hits = 0;
    spare += seconds;
    while (spare >= STEP && !finished) {
      spare -= STEP; time += STEP;
      world.step();
      const b = ball.translation();
      if (b.y < BALL_R * 0.7 && b.z > DECK_END) gutter = true;
      if (doneAt === null && (b.z < DECK_END || time > MAX_ROLL_TIME)) doneAt = time;
      let moving = false;
      for (const pin of pins) {
        const v = pin.body.linvel(), w = pin.body.angvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (!pin.hit && speed > 0.25) { pin.hit = true; hits++; }
        if (pin.body.translation().y > -0.3 && (speed > 0.06 || Math.hypot(w.x, w.z) > 0.25)) moving = true;
      }
      if (doneAt !== null && ((!moving && time - doneAt > 0.35) || time - doneAt > SETTLE_TIME)) finished = true;
    }
    return hits;
  }
  return {
    ball, pins, throwBall, advance,
    isFinished: () => finished,
    result: () => ({ gutter, standing: pins.filter(p => !isDown(p)).map(p => p.spot) }),
    free: () => world.free(),
  };
}
