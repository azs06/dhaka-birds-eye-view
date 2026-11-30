import * as THREE from "three";

export const BRAKE_SPEED = 18;
export const CRUISE_SPEED = 29;
export const BOOST_SPEED = 54;
export const DEFAULT_FLIGHT_ALTITUDE = 130;
export const MIN_FLIGHT_ALTITUDE = 10;
// True isometric elevation arctan(1 / sqrt(2)) ≈ 35.264°: sin = 1/sqrt(3), cos = sqrt(2/3).
export const ISO_PITCH_SIN = 1 / Math.sqrt(3);
export const ISO_PITCH_COS = Math.sqrt(2 / 3);
export const ISO_CAMERA_DISTANCE = 1_650;
// The cloud layer is pinned in the sky and the flight ceiling is worked out
// from it, so the bird can climb through the clouds and level off above them.
// Cloud origins fill the band from the base up through the layer depth; the
// lowest puff bottom hangs about 30 m under an origin at full weather scale.
export const CLOUD_BASE_ALTITUDE = 780;
export const CLOUD_LAYER_DEPTH = 260;
// How far a puff's top can stand above its cloud's origin: the builder lifts a
// puff by up to 14 m and gives it a half-height of up to 24 m, and overcast
// weather scales the whole cloud by up to 1.24.
const CLOUD_PUFF_RISE = Math.ceil((14 + 24) * 1.24);
// Clear air between the highest possible cloud top and the ceiling. It is
// deeper than CEILING_EASE_DEPTH, so the climb only starts to ease once the
// bird, and the chase camera riding above it, are out of the tops.
const CLOUD_TOP_CLEARANCE = 112;
export const MAX_FLIGHT_ALTITUDE = CLOUD_BASE_ALTITUDE + CLOUD_LAYER_DEPTH + CLOUD_PUFF_RISE + CLOUD_TOP_CLEARANCE;
// Rain falls out of the cloud layer: 1 below the base, 0 once above the
// highest cloud origin. Rain streaks and the rain bed in the mix both use it.
export const rainBelowClouds = (altitude: number) =>
  1 - THREE.MathUtils.smoothstep(altitude, CLOUD_BASE_ALTITUDE, CLOUD_BASE_ALTITUDE + CLOUD_LAYER_DEPTH);
// Clouds wrap within this distance of the camera on both axes, so the sky
// stays populated anywhere in the flight area.
export const CLOUD_FIELD_RADIUS = 2800;
// Clouds fade to nothing over this outer band of the field before they wrap.
export const CLOUD_EDGE_FADE = 400;
// A cloud also thins out as the camera closes on one of its puffs and is gone
// just before the camera would touch it: the puffs are single-sided shells, so
// from inside they would otherwise clip against the near plane and then vanish.
export const CLOUD_NEAR_FADE_START = 45;
export const CLOUD_NEAR_FADE_END = 6;
// The haze was tuned for views from this height and below. Higher up it thins
// in step with the longer sightline to the ground, so the city reads from the
// ceiling as it does from here.
export const HAZE_REFERENCE_ALTITUDE = 650;
// ...but never below this density, which on a clear day still veils the edge
// of the ground plane beyond the flight bounds and hides the camera's 8 km far
// plane. Weather whose own haze is already thinner, as at night, is left as is.
export const MIN_THINNED_HAZE_DENSITY = 0.0003;
// The isometric camera's sightline to the ground at the haze reference
// altitude; a longer one thins the haze to match in the same way.
export const ISO_HAZE_REFERENCE_REACH = 2_550;
// Above this height the isometric view widens and its centre sinks toward the
// midpoint between the bird and the street, reaching the ceiling span at the
// ceiling, so the drop-pin's ground marker stays in frame under a high bird.
// The ceiling span still keeps the frame's far corners inside the loaded tiles.
export const ISO_HIGH_FRAMING_START = 650;
export const ISO_CEILING_SPAN = 1_200;
export const CEILING_EASE_DEPTH = 90;
// Descent eases out over the last stretch above the floor, so the bird levels
// off into a skim instead of hitting the floor and being kicked back up.
export const FLOOR_EASE_DEPTH = 16;
export const MIN_CEILING_CLIMB_SPEED = 1.8;
// Landing reach: landmark perches are big rooftop targets, treetops are tighter.
export const LANDMARK_LANDING_RADIUS = 34;
export const TREE_LANDING_RADIUS = 26;
// A crow spots its perch long before it reaches it and spends the last stretch
// bleeding off speed. These radii give the approach a calm, unhurried shape:
// notice, flare, then settle.
export const LANDING_APPROACH_RADIUS = 200;
export const LANDING_FLARE_RADIUS = 70;
// Speeds held at the edge of the approach cone and at the perch itself.
export const LANDING_APPROACH_SPEED = 22;
export const LANDING_FLARE_SPEED = 11;
// Only perches inside this forward cone count as an approach target, so merely
// passing a rooftop never grabs the throttle.
export const LANDING_APPROACH_COS = 0.5;
// Committed landings fly themselves in; these bound how that glide behaves.
export const LANDING_COMMIT_SPEED = 19;
export const LANDING_CAPTURE_DISTANCE = 4.5;
// Tree perches are spatially hashed so the per-frame nearest-perch search only
// touches the 3x3 cells around the bird instead of every tree in the city.
export const TREE_PERCH_CELL_SIZE = 160;
// Slow work in the frame loop runs on wall-clock cadences, so the game behaves
// the same at 60, 75 or 90 fps. Each is set just under a whole number of 60 Hz
// frames (12, 3 and 15), so a 60 Hz panel keeps the old frame cadence instead
// of alternating it with one frame more whenever vsync timestamps jitter.
//
// The crow's timed shadow refresh, about 5 Hz. The world is static enough
// that redrawing the shadow map every frame is pure waste; this only keeps a
// low-flying bird's own shadow tracking it.
export const SHADOW_REFRESH_MS = 195;
// The crow's shadow is drawn only within this height of the roof or ground
// below it, scaled with the bird (the isometric view enlarges it). The
// citywide map has ~3.5 m texels, so a ~1.2 m bird is at best a single soft
// texel, and higher up that speck lands tens of metres away from the bird
// where it no longer reads as its shadow. Above the line the bird stops
// casting altogether, which also keeps a frozen copy of it out of passes
// other triggers make. The margin stops a bird cruising at the line from
// toggling it back and forth.
export const BIRD_SHADOW_MAX_HEIGHT = 60;
export const BIRD_SHADOW_HEIGHT_MARGIN = 6;
// Shadow passes asked for by district tiles changing detail or streaming in
// are coalesced to at most one this often. While turning, tiles change on
// most detail checks, and a full pass costs about as much as a whole frame;
// a far tile missing its shadow for a few hundred milliseconds is invisible.
export const WORLD_SHADOW_COALESCE_MS = 400;
// The district-tile detail pass, about 5 Hz.
export const TILE_DETAIL_MS = 195;
// Floating world labels re-fade about 20 times a second; the place chip and
// the nearest-landmark lookup, which change slowly, about 4 times a second.
export const LABEL_FADE_MS = 45;
export const PLACE_LOOKUP_MS = 245;
// The flight sound's wind, city and harmony layers all glide to their targets
// with time constants of 0.38 s or more, so retargeting them 10 times a second
// is indistinguishable from every frame.
export const FLIGHT_AUDIO_MS = 95;
// Frame pacing off the active flight path: a slow tick while paused or behind
// the title screen, and a reduced rate when the window is visible but another
// app has focus. Active flight is paced to the display instead (frame-pacer.ts).
export const UNFOCUSED_FRAME_MS = 1000 / 24;
export const PAUSED_FRAME_MS = 1000 / 10;
export const TITLE_FRAME_MS = 1000 / 8;
// A frame may run this fraction of its budget early, so vsync jitter never
// pushes a due frame onto the next vsync.
export const FRAME_PACING_TOLERANCE = 0.25;
// A frame that lands this close to its slot re-anchors the schedule to itself,
// so the time-budget grid does not drift against the vsyncs it lands on.
export const FRAME_RESYNC_MS = 1;
// The on-screen FPS readout averages real frame intervals over this window,
// so it changes about twice a second and stays readable.
export const FPS_READOUT_WINDOW_MS = 500;
// The minimap is drawn on a fixed 148 px canvas (`.map-canvas` in globals.css)
// and scaled, so the bird marker is placed in those pixels. Its heading is
// written in half-degree steps, far finer than the 11 px arrowhead can show.
export const MAP_CANVAS_PX = 148;
export const MAP_BIRD_TURN_STEP = Math.PI / 360;
// The rain streaks use the raw wind vector; the bird uses a fraction of it so a
// stiff Dhaka breeze is a drift you correct for, never a fight you cannot win.
export const WIND_DRIFT_SCALE = 0.34;
