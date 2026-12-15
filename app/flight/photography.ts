import * as THREE from "three";

export const initialLens = { pan: 0, tilt: 0, lift: 0, slide: 0, travel: 0, zoom: 1, exposure: 0 };
export type Lens = typeof initialLens;

// Keep a separate camera so the chase spring and isometric zoom survive a shoot.
export function photoCamera() {
  const lens = new THREE.PerspectiveCamera();
  const origin = new THREE.PerspectiveCamera();
  return {
    start(camera: THREE.PerspectiveCamera) { origin.copy(camera); },
    startIsometric(camera: THREE.PerspectiveCamera, ortho: THREE.OrthographicCamera, target: THREE.Vector3, span: number) {
      origin.copy(camera);
      const distance = (span * 0.5) / Math.tan(THREE.MathUtils.degToRad(origin.fov * 0.5));
      origin.position.copy(ortho.position).sub(target);
      if (origin.position.lengthSq() === 0) origin.position.set(1, 1, 1);
      origin.position.normalize().multiplyScalar(distance).add(target);
      origin.position.y = Math.max(2, origin.position.y);
      origin.lookAt(target);
    },
    frame(settings: Lens, aspect: number) {
      lens.copy(origin);
      lens.aspect = aspect;
      lens.zoom = settings.zoom;
      lens.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, -THREE.MathUtils.degToRad(settings.pan));
      lens.rotateX(THREE.MathUtils.degToRad(settings.tilt));
      lens.translateX(settings.slide);
      lens.translateZ(-settings.travel);
      lens.position.y = Math.max(2, lens.position.y + settings.lift);
      lens.updateProjectionMatrix();
      return lens;
    },
  };
}

export function drawPostcard(ctx: CanvasRenderingContext2D, label: string) {
  const { width, height } = ctx.canvas;
  const size = Math.min(width, height);
  const margin = size * .035;
  const shade = ctx.createLinearGradient(0, height - size * .38, 0, height);
  shade.addColorStop(0, "transparent");
  shade.addColorStop(1, "rgba(17,12,28,.88)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#fff6dd";
  ctx.lineWidth = size * .008;
  ctx.strokeRect(0, 0, width, height);
  ctx.fillStyle = "#fff6dd";
  ctx.font = "italic " + size * .075 + "px Georgia, serif";
  ctx.fillText(label, margin, height - size * .101, width - 2 * margin);
  ctx.font = "600 " + size * .026 + "px sans-serif";
  ctx.fillText("D H A K A   ·   ঢাকা", margin, height - size * .045, width * .5);
}
