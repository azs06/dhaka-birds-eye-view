import * as THREE from "three";
import { type Locale, placeName } from "../../i18n";
import { clamp } from "../../lib/math";
import { freezeStaticTransforms } from "../freeze-transforms";
import { coordinatesToWorld } from "../geo";
import { AREA_LANDMARKS, WATER_LANDMARKS } from "../landmark-data";
import type { WorldLabelEntry } from "../types";
import type { CityContext } from "./context";

export function addPlaceLabels(city: CityContext) {
  const { scene } = city;
  const worldLabels = (scene.userData.worldLabels as WorldLabelEntry[] | undefined) ?? [];
  scene.userData.worldLabels = worldLabels;
  const strokePlacePill = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  const makePlaceSprite = (
    rawLabel: string,
    position: THREE.Vector3,
    bg: string,
    fg: string,
    scaleX: number,
    fadeNear: number,
    fadeFar: number,
    maxOpacity: number,
  ) => {
    const canvas = document.createElement("canvas");
    canvas.width = 448;
    canvas.height = 84;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const draw = () => {
      const locale = (scene.userData.labelLocale as Locale | undefined) ?? "en";
      const content = placeName(locale, rawLabel);
      const family = (scene.userData.labelFontFamily as string | undefined)
        ?? (locale === "bn"
          ? `${getComputedStyle(document.body).getPropertyValue("--font-bangla") || "sans-serif"}, sans-serif`
          : `${getComputedStyle(document.body).getPropertyValue("--font-latin-display") || "sans-serif"}, system-ui, sans-serif`);
      context.clearRect(0, 0, 448, 84);
      let size = locale === "bn" ? 30 : 25;
      do {
        context.font = `500 ${size}px ${family}`;
        size -= 2;
      } while (size > 15 && context.measureText(content).width > 392);
      const pillW = clamp(context.measureText(content).width + 48, 136, 434);
      const pillH = 58;
      const pillX = (448 - pillW) / 2;
      const pillY = (84 - pillH) / 2;
      context.fillStyle = bg;
      strokePlacePill(context, pillX, pillY, pillW, pillH, 29);
      context.fill();
      context.strokeStyle = "rgba(246, 240, 225, 0.18)";
      context.lineWidth = 1.5;
      context.stroke();
      context.fillStyle = fg;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(content, 224, locale === "bn" ? 44 : 43);
      texture.needsUpdate = true;
    };
    draw();
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    label.position.copy(position);
    label.scale.set(scaleX, scaleX * (84 / 448), 1);
    label.visible = false;
    worldLabels.push({ sprite: label, fadeNear, fadeFar, maxOpacity, redraw: draw });
    return label;
  };
  const areaLabels = new THREE.Group();
  areaLabels.name = "Greater Dhaka area labels";
  for (const landmark of AREA_LANDMARKS) {
    const worldPos = coordinatesToWorld(landmark.lat, landmark.lon);
    const label = makePlaceSprite(
      landmark.label,
      new THREE.Vector3(worldPos.x, Math.min(62, landmark.altitude * 0.65 + 14), worldPos.y),
      "rgba(38, 31, 28, 0.52)",
      "#f6f0e1",
      56,
      360,
      720,
      0.66,
    );
    if (label) areaLabels.add(label);
  }
  // The groups never move; their label sprites stay auto-updating, since the
  // frame loop rescales them.
  freezeStaticTransforms(areaLabels);
  scene.add(areaLabels);
  const waterLabels = new THREE.Group();
  waterLabels.name = "Greater Dhaka waterway labels";
  for (const landmark of WATER_LANDMARKS) {
    const worldPos = coordinatesToWorld(landmark.lat, landmark.lon);
    const label = makePlaceSprite(
      landmark.label,
      new THREE.Vector3(worldPos.x, 22, worldPos.y),
      "rgba(36, 58, 60, 0.58)",
      "#dceee8",
      62,
      420,
      820,
      0.72,
    );
    if (label) waterLabels.add(label);
  }
  freezeStaticTransforms(waterLabels);
  scene.add(waterLabels);
}
