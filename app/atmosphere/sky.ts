import * as THREE from "three";
import type { WeatherSnapshot } from "./weather-types";
import { smoothRange } from "../lib/math";

export type SkyPreset = { id: string; label: string; hour: number | null };
// Hours chosen against Dhaka's actual solar day (sunrise ~05:15, sunset ~18:45)
// so each preset lands on a genuinely distinct sun elevation rather than a
// nominally different clock reading.
export const SKY_PRESETS: SkyPreset[] = [
  { id: "live", label: "LIVE", hour: null },
  { id: "dawn", label: "DAWN", hour: 5.7 },
  { id: "noon", label: "NOON", hour: 12.5 },
  { id: "golden", label: "GOLDEN", hour: 18.1 },
  { id: "dusk", label: "DUSK", hour: 18.9 },
  { id: "night", label: "NIGHT", hour: 22 },
];

const DHAKA_SKY_LOCATION = { lat: 23.7715, lon: 90.4165 };

export function solarPosition(at: Date) {
  const julianDay = at.getTime() / 86_400_000 + 2_440_587.5;
  const daysSinceJ2000 = julianDay - 2_451_545;
  const meanLongitude = THREE.MathUtils.degToRad((280.46 + 0.9856474 * daysSinceJ2000) % 360);
  const meanAnomaly = THREE.MathUtils.degToRad((357.528 + 0.9856003 * daysSinceJ2000) % 360);
  const eclipticLongitude = meanLongitude
    + THREE.MathUtils.degToRad(1.915) * Math.sin(meanAnomaly)
    + THREE.MathUtils.degToRad(0.02) * Math.sin(2 * meanAnomaly);
  const obliquity = THREE.MathUtils.degToRad(23.439 - 0.0000004 * daysSinceJ2000);
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(eclipticLongitude), Math.cos(eclipticLongitude));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const siderealDegrees = (280.46061837 + 360.98564736629 * daysSinceJ2000 + DHAKA_SKY_LOCATION.lon) % 360;
  const hourAngle = THREE.MathUtils.degToRad(((siderealDegrees - THREE.MathUtils.radToDeg(rightAscension) + 540) % 360) - 180);
  const latitude = THREE.MathUtils.degToRad(DHAKA_SKY_LOCATION.lat);
  const elevation = Math.asin(
    Math.sin(latitude) * Math.sin(declination)
    + Math.cos(latitude) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude),
  ) + Math.PI;
  return { elevation, azimuth };
}

// Dhaka keeps a fixed UTC+6 offset with no daylight saving, so a local hour maps
// to an absolute instant without any timezone database.
const DHAKA_UTC_OFFSET_MS = 6 * 3_600_000;

/** Absolute epoch ms for a given local Dhaka hour on the reference day. */
export function dhakaInstantAtHour(hour: number, reference = Date.now()) {
  const localNow = reference + DHAKA_UTC_OFFSET_MS;
  const localDayStart = Math.floor(localNow / 86_400_000) * 86_400_000;
  return localDayStart + hour * 3_600_000 - DHAKA_UTC_OFFSET_MS;
}

export function liveDaylightAmount(weather: WeatherSnapshot, now: number, solarElevation: number) {
  const sunrise = Date.parse(weather.sunriseAt);
  const sunset = Date.parse(weather.sunsetAt);
  if (!Number.isFinite(sunrise) || !Number.isFinite(sunset) || sunrise >= sunset) {
    return smoothRange(THREE.MathUtils.radToDeg(solarElevation), -6, 7);
  }
  const dawn = smoothRange(now, sunrise - 35 * 60_000, sunrise + 25 * 60_000);
  const dusk = 1 - smoothRange(now, sunset - 25 * 60_000, sunset + 35 * 60_000);
  return Math.min(dawn, dusk);
}
