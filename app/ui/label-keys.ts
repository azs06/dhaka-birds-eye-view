import type { Strings } from "../i18n";

// Flight keys are captured on `window`, so they fire even while a HUD control has
// focus. Blanket-ignoring every key while a control is focused is too blunt — it
// would kill "press P to resume" the moment the pause dialog focuses its own
// resume button. Instead, work out which keys the focused control legitimately
// owns and surrender only those.
export const FLIGHT_MODE_KEYS = {
  "braking": "modeBraking",
  "surge": "modeSurge",
  "climb": "modeClimb",
  "dive": "modeDive",
  "slow-glide": "modeSlowGlide",
  "cruise": "modeCruise",
} as const satisfies Record<string, keyof Strings>;
export const SKY_PRESET_KEYS: Record<string, keyof Strings> = {
  live: "skyLive",
  dawn: "skyDawn",
  noon: "skyNoon",
  golden: "skyGolden",
  dusk: "skyDusk",
  night: "skyNight",
};
export const SKY_NOTE_KEYS: Record<string, keyof Strings> = {
  live: "skyLiveNote",
  dawn: "skyDawnNote",
  noon: "skyNoonNote",
  golden: "skyGoldenNote",
  dusk: "skyDuskNote",
  night: "skyNightNote",
};
