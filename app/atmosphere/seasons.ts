import type { WeatherMode, WeatherSnapshot } from "./weather-types";

// Art direction, not a climate forecast. Manual season previews use a typical
// afternoon, while automatic colour follows the date and keeps observed weather.
export const seasons = {
  grishma: { en: "Summer", bn: "গ্রীষ্ম", leaf: [1.29, 1.04, .76], haze: 0xffc288, density: 1.16, mode: "clear", temp: 35 },
  barsha: { en: "Monsoon", bn: "বর্ষা", leaf: [.72, 1.24, .98], haze: 0x9cbccc, density: 1.09, mode: "rain", temp: 29 },
  sharat: { en: "Autumn", bn: "শরৎ", leaf: [.96, 1.16, .87], haze: 0x9dd7ff, density: .79, mode: "cloudy", temp: 30 },
  hemanta: { en: "Late autumn", bn: "হেমন্ত", leaf: [1.65, 1.03, .63], haze: 0xffd695, density: 1.07, mode: "clear", temp: 26 },
  sheet: { en: "Winter", bn: "শীত", leaf: [1.12, .88, .94], haze: 0xcbd8ec, density: 1.22, mode: "fog", temp: 18 },
  basanta: { en: "Spring", bn: "বসন্ত", leaf: [1.23, 1.3, .83], haze: 0xffbeb1, density: .92, mode: "clear", temp: 27 },
} as const;
export const seasonIds = Object.keys(seasons) as (keyof typeof seasons)[];
export type Season = "auto" | keyof typeof seasons;
export const skies = {
  clear: ["Clear", 8, 0], cloudy: ["Cloudy", 58, 0], fog: ["Foggy", 70, 0],
  drizzle: ["Drizzle", 76, .5], rain: ["Rain", 89, 2], storm: ["Thunderstorm", 100, 6],
} as const;
export const weatherIds = Object.keys(skies) as WeatherMode[];
export type Conditions = { season: Season; weather: "auto" | WeatherMode };
export const automatic: Conditions = { season: "auto", weather: "auto" };

export function readConditions(search: string): Conditions {
  const params = new URLSearchParams(search);
  return {
    season: seasonIds.find(id => id === params.get("season")) ?? "auto",
    weather: weatherIds.find(id => id === params.get("weather")) ?? "auto",
  };
}

export function seasonAt(date: Date) {
  const local = new Date(date.getTime() + 6 * 3600000);
  const day = (local.getUTCMonth() + 1) * 100 + local.getUTCDate();
  if (day < 214 || day >= 1216) return "sheet";
  if (day < 414) return "basanta";
  if (day < 615) return "grishma";
  if (day < 816) return "barsha";
  if (day < 1016) return "sharat";
  return "hemanta";
}

export function previewWeather(live: WeatherSnapshot, choice: Conditions): WeatherSnapshot {
  const season = choice.season === "auto" ? null : seasons[choice.season];
  const mode = choice.weather === "auto" ? season?.mode : choice.weather;
  if (!mode) return live;
  const [label, cloudCover, precipitation] = skies[mode];
  const temperature = season?.temp ?? live.temperature;
  return { ...live, mode, label, cloudCover, precipitation, temperature,
    apparentTemperature: season ? temperature : live.apparentTemperature };
}
