import * as THREE from "three";
import { clamp, seededRandom } from "../lib/math";

type AirflowVfx = {
  setWingtips: (left: THREE.Object3D | null, right: THREE.Object3D | null) => void;
  update: (
    dt: number,
    velocity: THREE.Vector3,
    cameraPosition: THREE.Vector3,
    speedAmount: number,
    verticalSpeed: number,
    boosting: boolean,
    active: boolean,
    reducedMotion: boolean,
  ) => void;
  dispose: () => void;
};

export function createAirflowVfx(scene: THREE.Scene, crow: THREE.Group): AirflowVfx {
  const random = seededRandom(2_606);
  // World-space air motes sit in the sky around the bird rather than rotating
  // with its pitch and roll, so climbing carries you up through falling wisps
  // and diving plunges you down through rising ones.
  const streakCount = 44;
  const positions = new Float32Array(streakCount * 6);
  const streaks = Array.from({ length: streakCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    lengthScale: 0.65 + random() * 0.85,
    drift: (random() - 0.5) * 1.4,
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({
    color: 0xe8f6f8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  lines.renderOrder = 20;
  lines.visible = false;
  scene.add(lines);

  // Twin gossamer slipstream ribbons peel off the outermost primary tips during
  // steep dives, swoops, climbs, and boost surges, tracing the bird's 3D arc.
  const trailSamples = 20;
  const ribbonVertexCount = 2 * trailSamples * 2;
  const ribbonPositions = new Float32Array(ribbonVertexCount * 3);
  const ribbonAlphas = new Float32Array(ribbonVertexCount);
  const ribbonIndices: number[] = [];
  for (let wing = 0; wing < 2; wing++) {
    const base = wing * trailSamples * 2;
    for (let i = 0; i < trailSamples; i++) {
      const t = i / (trailSamples - 1);
      // Fade in just behind the feather tip and taper smoothly to nothing.
      const fade = Math.sin(Math.min(1, t * 5.5) * (Math.PI * 0.5)) * Math.pow(1 - t, 1.45);
      ribbonAlphas[base + i * 2] = fade;
      ribbonAlphas[base + i * 2 + 1] = fade;
      if (i + 1 < trailSamples) {
        const a = base + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        ribbonIndices.push(a, c, b, b, c, d);
      }
    }
  }
  const ribbonGeometry = new THREE.BufferGeometry();
  const ribbonPosAttr = new THREE.BufferAttribute(ribbonPositions, 3);
  ribbonGeometry.setAttribute("position", ribbonPosAttr);
  ribbonGeometry.setAttribute("aAlpha", new THREE.BufferAttribute(ribbonAlphas, 1));
  ribbonGeometry.setIndex(ribbonIndices);
  const ribbonUniforms = {
    uColor: { value: new THREE.Color(0xf0fafb) },
    uOpacity: { value: 0 },
  };
  const ribbonMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    uniforms: ribbonUniforms,
    vertexShader: `
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        gl_FragColor = vec4(uColor, vAlpha * uOpacity);
      }
    `,
  });
  const ribbon = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 19;
  ribbon.visible = false;
  scene.add(ribbon);

  const leftHistory = new Float32Array(trailSamples * 3);
  const rightHistory = new Float32Array(trailSamples * 3);
  let leftTip: THREE.Object3D | null = null;
  let rightTip: THREE.Object3D | null = null;
  let trailPrimed = false;
  let streaksPrimed = false;
  let smoothedTrailOpacity = 0;
  const lastBirdPos = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  const velDir = new THREE.Vector3(0, 0, -1);
  const tipL = new THREE.Vector3();
  const tipR = new THREE.Vector3();
  const prevTipL = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const sideVec = new THREE.Vector3();

  const halfX = 28;
  const halfY = 22;
  const halfZ = 28;

  const respawnStreak = (streak: (typeof streaks)[number], forwardBias: boolean) => {
    let ox = (random() - 0.5) * halfX * 2;
    let oy = (random() - 0.5) * halfY * 2;
    let oz = (random() - 0.5) * halfZ * 2;
    if (forwardBias) {
      const along = ox * velDir.x + oy * velDir.y + oz * velDir.z;
      if (along < 4) {
        const push = (4 - along) + random() * 16;
        ox += velDir.x * push;
        oy += velDir.y * push;
        oz += velDir.z * push;
      }
    }
    streak.x = anchor.x + clamp(ox, -halfX, halfX);
    streak.y = anchor.y + clamp(oy, -halfY, halfY);
    streak.z = anchor.z + clamp(oz, -halfZ, halfZ);
    // Keep wisps out of the bird's immediate body & camera line so streaks frame
    // the periphery rather than stabbing across the wings.
    const bx = streak.x - crow.position.x;
    const by = streak.y - crow.position.y;
    const bz = streak.z - crow.position.z;
    const distSq = bx * bx + by * by + bz * bz;
    if (distSq < 36) {
      const inv = 6.2 / Math.max(Math.sqrt(distSq), 0.001);
      streak.x = crow.position.x + bx * inv;
      streak.y = crow.position.y + by * inv;
      streak.z = crow.position.z + bz * inv;
    }
  };

  const writeRibbonWing = (history: Float32Array, wingIndex: number, cameraPosition: THREE.Vector3, widthScale: number) => {
    const baseVertex = wingIndex * trailSamples * 2;
    for (let i = 0; i < trailSamples; i++) {
      const idx = i * 3;
      const px = history[idx];
      const py = history[idx + 1];
      const pz = history[idx + 2];
      const prevIdx = Math.max(0, i - 1) * 3;
      const nextIdx = Math.min(trailSamples - 1, i + 1) * 3;
      tangent.set(
        history[prevIdx] - history[nextIdx],
        history[prevIdx + 1] - history[nextIdx + 1],
        history[prevIdx + 2] - history[nextIdx + 2],
      );
      if (tangent.lengthSq() < 1e-6) tangent.copy(velDir);
      else tangent.normalize();
      toCam.set(cameraPosition.x - px, cameraPosition.y - py, cameraPosition.z - pz);
      sideVec.crossVectors(tangent, toCam);
      if (sideVec.lengthSq() < 1e-6) sideVec.set(1, 0, 0);
      else sideVec.normalize();

      const t = i / (trailSamples - 1);
      const halfWidth = widthScale * Math.sin(Math.pow(1 - t, 0.72) * Math.PI * 0.88);
      const v0 = (baseVertex + i * 2) * 3;
      const v1 = v0 + 3;
      ribbonPositions[v0] = px - sideVec.x * halfWidth;
      ribbonPositions[v0 + 1] = py - sideVec.y * halfWidth;
      ribbonPositions[v0 + 2] = pz - sideVec.z * halfWidth;
      ribbonPositions[v1] = px + sideVec.x * halfWidth;
      ribbonPositions[v1 + 1] = py + sideVec.y * halfWidth;
      ribbonPositions[v1 + 2] = pz + sideVec.z * halfWidth;
    }
  };

  return {
    setWingtips(left, right) {
      leftTip = left;
      rightTip = right;
      trailPrimed = false;
    },
    update(dt, velocity, cameraPosition, speedAmount, verticalSpeed, boosting, active, reducedMotion) {
      const flowSpeed = velocity.length();
      if (flowSpeed > 0.5) velDir.copy(velocity).divideScalar(flowSpeed);

      const verticalEffort = clamp((Math.abs(verticalSpeed) - 6.5) / 16, 0, 1);
      const speedRush = clamp((speedAmount - 0.72) / 0.28, 0, 1);
      const wispIntensity = !active || reducedMotion
        ? 0
        : clamp(verticalEffort * 0.55 + speedRush * 0.42 + (boosting ? 0.26 : 0), 0, 1);

      lines.visible = wispIntensity > 0.015;
      if (lines.visible) {
        material.opacity = wispIntensity * 0.14;
        anchor.copy(crow.position).addScaledVector(velDir, 14);
        const teleported = !streaksPrimed || crow.position.distanceToSquared(lastBirdPos) > 10_000;
        lastBirdPos.copy(crow.position);
        if (teleported) {
          for (let i = 0; i < streaks.length; i++) respawnStreak(streaks[i], false);
          streaksPrimed = true;
        }
        const tailSpanBase = clamp(flowSpeed * (0.02 + wispIntensity * 0.03), 0.75, 3.6);
        for (let index = 0; index < streaks.length; index++) {
          const streak = streaks[index];
          streak.y += dt * streak.drift;
          if (
            Math.abs(streak.x - anchor.x) > halfX ||
            Math.abs(streak.y - anchor.y) > halfY ||
            Math.abs(streak.z - anchor.z) > halfZ
          ) {
            respawnStreak(streak, true);
          }
          const span = tailSpanBase * streak.lengthScale;
          const offset = index * 6;
          positions[offset] = streak.x;
          positions[offset + 1] = streak.y;
          positions[offset + 2] = streak.z;
          positions[offset + 3] = streak.x - velDir.x * span;
          positions[offset + 4] = streak.y - velDir.y * span;
          positions[offset + 5] = streak.z - velDir.z * span;
        }
        geometry.attributes.position.needsUpdate = true;
      }

      const targetTrail = !active || reducedMotion || !leftTip || !rightTip
        ? 0
        : clamp(verticalEffort * 0.68 + clamp((speedAmount - 0.7) / 0.3, 0, 1) * 0.48 + (boosting ? 0.36 : 0), 0, 1);
      smoothedTrailOpacity = THREE.MathUtils.lerp(smoothedTrailOpacity, targetTrail, 1 - Math.exp(-5 * dt));

      if (leftTip && rightTip && (smoothedTrailOpacity > 0.012 || !trailPrimed)) {
        leftTip.getWorldPosition(tipL);
        rightTip.getWorldPosition(tipR);
        prevTipL.set(leftHistory[0], leftHistory[1], leftHistory[2]);
        if (!trailPrimed || tipL.distanceToSquared(prevTipL) > 36) {
          for (let i = 0; i < trailSamples; i++) {
            const idx = i * 3;
            leftHistory[idx] = tipL.x;
            leftHistory[idx + 1] = tipL.y;
            leftHistory[idx + 2] = tipL.z;
            rightHistory[idx] = tipR.x;
            rightHistory[idx + 1] = tipR.y;
            rightHistory[idx + 2] = tipR.z;
          }
          trailPrimed = true;
        } else {
          leftHistory.copyWithin(3, 0, (trailSamples - 1) * 3);
          rightHistory.copyWithin(3, 0, (trailSamples - 1) * 3);
          leftHistory[0] = tipL.x;
          leftHistory[1] = tipL.y;
          leftHistory[2] = tipL.z;
          rightHistory[0] = tipR.x;
          rightHistory[1] = tipR.y;
          rightHistory[2] = tipR.z;
        }
      }

      ribbon.visible = smoothedTrailOpacity > 0.012 && trailPrimed;
      if (ribbon.visible) {
        ribbonUniforms.uOpacity.value = smoothedTrailOpacity * 0.16;
        const widthScale = 0.048 + smoothedTrailOpacity * 0.036;
        writeRibbonWing(leftHistory, 0, cameraPosition, widthScale);
        writeRibbonWing(rightHistory, 1, cameraPosition, widthScale);
        ribbonPosAttr.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(lines);
      scene.remove(ribbon);
      geometry.dispose();
      material.dispose();
      ribbonGeometry.dispose();
      ribbonMaterial.dispose();
    },
  };
}
