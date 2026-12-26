import { seasonAt, seasons, type Season } from "./seasons";
import { LEAF_TINT } from "../world/foliage";
import { waterSky } from "../world/water";
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { CLOUD_SHADOW, setCloudShadowDriftSpeed } from "./cloud-shadows";
import { dhakaInstantAtHour, liveDaylightAmount, solarPosition } from "./sky";
import { DEFAULT_WEATHER, type WeatherMode, type WeatherSnapshot } from "./weather-types";
import { rainBelowClouds } from "../flight/constants";
import { clamp, seededRandom, smoothRange } from "../lib/math";
import { FOLIAGE_NIGHT, FOLIAGE_SUN, FOLIAGE_WIND_TARGET } from "../world/foliage";
import { NIGHT_WINDOW_GLOW, NIGHT_WINDOW_TINT } from "../world/night-windows";

type WeatherVfx = {
  setSeason: (season: Season) => void;
  apply: (weather: WeatherSnapshot) => void;
  update: (dt: number, anchor: THREE.Vector3, paused: boolean, isoSpan?: number, altitude?: number) => void;
  /** Horizontal air movement in world units per second, for pushing the bird. */
  readWind: (target: THREE.Vector3) => THREE.Vector3;
  /** Local Dhaka hour to render the sky at, or null to follow the real clock. */
  setSkyHour: (hour: number | null) => void;
  dispose: () => void;
};

export function createWeatherVfx(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  sky: Sky,
  hemisphere: THREE.HemisphereLight,
  sun: THREE.DirectionalLight,
  skyFill: THREE.DirectionalLight,
  reducedMotion: boolean,
  onThunder: (strength: number, delay: number) => void,
): WeatherVfx {
  const random = seededRandom(9_071);
  const maxDrops = reducedMotion ? 520 : 1_100;
  const positions = new Float32Array(maxDrops * 6);
  const dropletPositions = new Float32Array(maxDrops * 3);
  const drops = Array.from({ length: maxDrops }, (_, index) => {
    // Golden-ratio ordering keeps every draw-range prefix distributed across
    // near, middle, and far layers (important when drizzle enables only 28%).
    const depth = (index * 0.618_033_988_75) % 1;
    const near = depth < 0.34;
    const radius = near ? 150 : depth < 0.72 ? 215 : 290;
    return {
      x: (random() - 0.5) * radius * 2,
      y: -45 + random() * 235,
      z: (random() - 0.5) * radius * 2,
      radius,
      speed: (near ? 78 : 52) + random() * (near ? 68 : 54),
      length: (near ? 7 : 3.8) + random() * (near ? 9.5 : 6),
    };
  });
  drops.forEach((drop, index) => {
    const lineOffset = index * 6;
    positions[lineOffset] = drop.x;
    positions[lineOffset + 1] = drop.y;
    positions[lineOffset + 2] = drop.z;
    positions[lineOffset + 3] = drop.x;
    positions[lineOffset + 4] = drop.y + drop.length;
    positions[lineOffset + 5] = drop.z;
    const pointOffset = index * 3;
    dropletPositions[pointOffset] = drop.x;
    dropletPositions[pointOffset + 1] = drop.y;
    dropletPositions[pointOffset + 2] = drop.z;
  });
  const rainGeometry = new THREE.BufferGeometry();
  const rainPosition = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  rainGeometry.setAttribute("position", rainPosition);
  const rainMaterial = new THREE.LineBasicMaterial({
    color: 0xb8dbe4,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
  });
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.frustumCulled = false;
  rain.renderOrder = 25;
  rain.visible = false;
  scene.add(rain);

  // The line layer supplies long, fast foreground streaks. A soft point-sprite
  // layer fills the middle and far field so rain has depth instead of looking
  // like a sparse cage of identical one-pixel lines.
  const dropletGeometry = new THREE.BufferGeometry();
  const dropletPosition = new THREE.BufferAttribute(dropletPositions, 3).setUsage(THREE.DynamicDrawUsage);
  dropletGeometry.setAttribute("position", dropletPosition);
  const dropletMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uColor: { value: new THREE.Color(0xb9dce5) },
      uOpacity: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uSlant: { value: 0 },
    },
    vertexShader: `
      uniform float uPixelRatio;
      varying float vDepthFade;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        float distanceToCamera = projectionMatrix[2][3] == 0.0 ? 165.0 : max(45.0, -viewPosition.z);
        gl_PointSize = clamp(520.0 / distanceToCamera, 1.6, 7.5) * uPixelRatio;
        gl_Position = projectionMatrix * viewPosition;
        vDepthFade = 1.0 - smoothstep(150.0, 460.0, distanceToCamera);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uSlant;
      varying float vDepthFade;
      void main() {
        vec2 drop = gl_PointCoord - vec2(0.5);
        drop.x += drop.y * uSlant;
        float core = 1.0 - smoothstep(0.035, 0.16, abs(drop.x));
        float lengthMask = 1.0 - smoothstep(0.34, 0.5, abs(drop.y));
        float taperedHead = smoothstep(-0.52, 0.18, drop.y);
        float alpha = core * lengthMask * taperedHead * uOpacity * (0.38 + vDepthFade * 0.62);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  const droplets = new THREE.Points(dropletGeometry, dropletMaterial);
  droplets.frustumCulled = false;
  droplets.renderOrder = 24;
  droplets.visible = false;
  scene.add(droplets);

  const starPositions = new Float32Array(420 * 3);
  for (let index = 0; index < 420; index++) {
    const radius = 4_200 + random() * 800;
    const azimuth = random() * Math.PI * 2;
    const elevation = 0.08 + random() * 1.18;
    starPositions[index * 3] = Math.cos(azimuth) * Math.cos(elevation) * radius;
    starPositions[index * 3 + 1] = Math.sin(elevation) * radius;
    starPositions[index * 3 + 2] = Math.sin(azimuth) * Math.cos(elevation) * radius;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xd9ecff,
    size: 5.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.visible = false;
  stars.renderOrder = -1;
  scene.add(stars);

  const lightning = new THREE.DirectionalLight(0xd8eeff, 0);
  lightning.position.set(-180, 520, -240);
  scene.add(lightning);

  let activeDrops = 0;
  // What the weather asks of the rain; update() dims both by how far the bird
  // has climbed out of the cloud layer.
  let raining = false;
  let rainOpacity = 0;
  let dropletOpacity = 0;
  let mode: WeatherMode = "cloudy";
  let windX = 0;
  let windZ = 0;
  let lightningClock = 28 + random() * 24;
  let lightningPulse = 0;
  let thunderActive = false;
  renderer.domElement.dataset.thunderActive = "false";
  let currentWeather = DEFAULT_WEATHER;
  let daylightRefreshClock = 0;
  let skyHourOverride: number | null = null;
  const sunDirection = new THREE.Vector3();
  const moonDirection = new THREE.Vector3();
  const nightColor = new THREE.Color();
  const dayColor = new THREE.Color();
  const twilightColor = new THREE.Color(0xd4886c);
  // Dust-laden air lit by a low sun: the colour of the haze at golden hour.
  const lowSunHazeColor = new THREE.Color(0xe8c193);
  const blendedBackground = new THREE.Color();
  let season: Season = "auto";
  const seasonalLight = new THREE.Color();
  const sunColor = new THREE.Color();
  const moonColor = new THREE.Color(0xa6caee);
  const highSunColor = new THREE.Color(0xffe3b4);
  const overcastSunColor = new THREE.Color(0xf0e2cb);
  const zenithColor = new THREE.Color();
  const lowSunZenithColor = new THREE.Color(0x8fa3c6);
  let nightGlow = 0;
  let glowingMaterials: THREE.MeshStandardMaterial[] | undefined;
  let glowingCount = 0;

  const clouds = scene.userData.clouds as THREE.Group[] ?? [];
  let cloudTint = 0;
  let cloudAmount = 0;
  const skyUniforms = sky.material.uniforms;

  const apply = (weather: WeatherSnapshot) => {
    const previousMode = mode;
    currentWeather = weather;
    mode = weather.mode;
    cloudAmount = clamp(weather.cloudCover / 100, 0, 1);
    raining = mode === "drizzle" || mode === "rain" || mode === "storm";
    const rainStrength = mode === "drizzle"
      ? 0.24
      : mode === "rain"
        ? clamp(0.48 + weather.precipitation * 0.11, 0.48, 0.82)
        : mode === "storm"
          ? 0.9
          : 0;
    activeDrops = Math.round(maxDrops * rainStrength);
    rainGeometry.setDrawRange(0, activeDrops * 2);
    dropletGeometry.setDrawRange(0, activeDrops);
    rainOpacity = 0.14 + rainStrength * 0.32;
    rainMaterial.color.set(mode === "storm" ? 0xc6e2ee : 0xb4d6de);
    dropletOpacity = 0.14 + rainStrength * 0.28;
    dropletMaterial.uniforms.uColor.value.set(mode === "storm" ? 0xd4eaf2 : 0xbcdde3);
    renderer.domElement.dataset.rainStrength = rainStrength.toFixed(2);
    renderer.domElement.dataset.rainDrops = activeDrops.toString();

    const windToward = THREE.MathUtils.degToRad(weather.windDirection + 180);
    const windScale = clamp(weather.windSpeed / 22, 0.06, 1.05);
    windX = Math.sin(windToward) * 7.5 * windScale;
    windZ = Math.cos(windToward) * 7.5 * windScale;
    dropletMaterial.uniforms.uSlant.value = clamp((windX + windZ) / 44, -0.34, 0.34);
    // Trees lean the same way the rain slants. A calm day still breathes; a
    // gusty one rolls visible gust fronts across the parks.
    FOLIAGE_WIND_TARGET.set(
      Math.sin(windToward),
      Math.cos(windToward),
      0.25 + clamp(weather.windSpeed / 28, 0, 1) * 0.6,
      0.2 + clamp(weather.windGusts / 38, 0, 1) * 0.7 + (mode === "storm" ? 0.4 : 0),
    );
    if (mode !== previousMode && (mode === "rain" || mode === "storm")) {
      lightningClock = mode === "storm" ? 20 + random() * 22 : 42 + random() * 36;
    }

    renderer.domElement.dataset.cloudCover = weather.cloudCover.toFixed(0);
    skyUniforms.turbidity.value = 3.2 + cloudAmount * 7.5 + (raining ? 3 : 0);
    skyUniforms.rayleigh.value = 3.2 - cloudAmount * 1.85;
    skyUniforms.mieCoefficient.value = 0.0032 + cloudAmount * 0.012;
    skyUniforms.mieDirectionalG.value = 0.84;
    waterSky.uWaterWind.value.set(windX, windZ);
    waterSky.uWaterRain.value = rainStrength;
    setCloudShadowDriftSpeed(4 + clamp(weather.windSpeed, 0, 40) * 0.32);
    NIGHT_WINDOW_TINT.value.setHex(mode === "fog" ? 0xffcd98 : 0xffb863);
    const visibleClouds = mode === "fog"
      ? Math.ceil(clouds.length * 0.45)
      : Math.round(clouds.length * clamp(cloudAmount * 1.12 + (raining ? 0.22 : 0), 0.14, 1));
    clouds.forEach((cloud, index) => {
      const weatherVisible = index < visibleClouds;
      cloud.userData.weatherVisible = weatherVisible;
      cloud.visible = weatherVisible;
      cloud.scale.setScalar(0.92 + cloudAmount * 0.32);
      cloud.userData.weatherSpeed = (0.28 + weather.windSpeed * 0.07) * (0.72 + (index % 4) * 0.12);
      // The frame loop multiplies this by the cloud's edge-of-field fade.
      cloud.userData.weatherOpacity = 0.32 + cloudAmount * 0.38;
    });
    updateSky();
  };

  const applyNightGlow = () => {
    glowingMaterials = scene.userData.nightGlowMaterials as THREE.MeshStandardMaterial[] | undefined;
    glowingCount = glowingMaterials?.length ?? 0;
    for (const material of glowingMaterials ?? []) {
      material.emissiveIntensity = (material.userData.nightGlowIntensity ?? 0.7) * nightGlow;
    }
  };

  // Day-cycle playback changes the light up to 20 times a second. Keep the
  // precipitation, wind and cloud distribution tied to actual weather changes.
  const updateSky = () => {
    const weather = currentWeather;
    const palette = seasons[season === "auto" ? seasonAt(new Date()) : season];
    LEAF_TINT.value.fromArray(palette.leaf);
    seasonalLight.setHex(palette.haze);
    // Visitors otherwise only ever see whatever hour it happens to be in Dhaka.
    // The override re-times the whole sky — sun vector, colour, stars, exposure —
    // by moving the instant every downstream calculation reads from.
    const now = skyHourOverride === null ? Date.now() : dhakaInstantAtHour(skyHourOverride);
    const solar = solarPosition(new Date(now));
    const solarElevation = THREE.MathUtils.radToDeg(solar.elevation);
    const daylight = liveDaylightAmount(weather, now, solar.elevation);
    const isNight = daylight < 0.08;
    const twilight = 1 - Math.abs(daylight * 2 - 1);
    const daylightStrength = smoothRange(daylight, 0.04, 0.92);
    const nightStrength = 1 - smoothRange(daylight, 0.025, 0.24);
    const nightHex = mode === "storm" ? 0x101c28 : mode === "rain" ? 0x132332 : 0x16293d;
    // Dust and sunlight make Dhaka's dry air cream rather than grey.
    const dayHex = mode === "fog" ? 0xe0d2b9
      : mode === "storm" ? 0x646c70
        : mode === "rain" ? 0x979d9a
          : mode === "cloudy" ? 0xdad0be
            : 0xeee4d3;
    nightColor.setHex(nightHex);
    dayColor.setHex(dayHex);
    blendedBackground.copy(nightColor).lerp(twilightColor, twilight * (1 - cloudAmount * 0.42)).lerp(dayColor, daylightStrength);
    // The fog, the far ground and the sky's horizon all take this colour, so
    // it has to follow the sun: soft sunlit mist at noon, warm amber while the
    // sun is low over the rivers.
    const lowSunWarmth = (1 - smoothRange(solarElevation, 5, 32)) * daylightStrength
      * (1 - cloudAmount * 0.55) * (mode === "clear" || mode === "cloudy" || mode === "fog" ? 1 : 0);
    blendedBackground.lerp(lowSunHazeColor, lowSunWarmth * 0.78);
    blendedBackground.lerp(seasonalLight, .14 * daylightStrength);
    scene.background = blendedBackground;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(blendedBackground);
      // Dhaka's dry-season haze: buildings lose their contrast gently by 3–4 km,
      // softening distant silhouettes into warm aerial perspective.
      const weatherFogDensity = mode === "fog"
        ? 0.00135
        : mode === "storm"
          ? 0.00095
          : mode === "rain"
            ? 0.00078
            : 0.00049 + cloudAmount * 0.00012;
      // At night, dense same-colour fog erases the ground before the player can
      // read it. Games retain aerial perspective but extend the useful sightline.
      const baseFogDensity = weatherFogDensity * palette.density * THREE.MathUtils.lerp(0.68, 1, daylightStrength)
        * (1 + lowSunWarmth * 0.24 + twilight * 0.14);
      scene.userData.baseFogDensity = baseFogDensity;
      scene.fog.density = baseFogDensity;
    }

    const horizontal = Math.cos(solar.elevation);
    sunDirection.set(
      Math.sin(solar.azimuth) * horizontal,
      Math.sin(solar.elevation),
      -Math.cos(solar.azimuth) * horizontal,
    ).normalize();
    // The Preetham sky model is only defined for a sun above the horizon; past
    // sunset it collapses the whole dome to black and hides the twilight gradient
    // that scene.background is already computing. Hand over as the sun sets.
    sky.visible = solarElevation > -1.2;
    // Stars fade in from late dusk rather than snapping on, so the zenith is
    // never an empty black field while the horizon is still lit.
    stars.visible = daylight < 0.52 && cloudAmount < 0.72 && !raining && mode !== "fog";
    starMaterial.opacity = clamp((0.82 - cloudAmount) * (1 - daylight / 0.52), 0, 0.82);
    skyUniforms.sunPosition.value.copy(sunDirection);
    renderer.domElement.dataset.daylightAmount = daylight.toFixed(3);
    renderer.domElement.dataset.sunElevation = solarElevation.toFixed(2);
    renderer.domElement.dataset.sunAzimuth = THREE.MathUtils.radToDeg(solar.azimuth).toFixed(2);
    // The horizon always matches the fog exactly. Overhead the dome keeps clear,
    // luminous sky colour instead of washing flat grey under ordinary cloud cover.
    blendedBackground.getRGB(skyUniforms.bevHazeColor.value as THREE.Color, THREE.SRGBColorSpace);
    const highSun = smoothRange(solarElevation, 6, 34);
    const hazeWash = THREE.MathUtils.lerp(0.06, 0.28, highSun) + cloudAmount * 0.22;
    zenithColor.setHex(mode === "clear" ? 0x6fb1da : mode === "cloudy" ? 0x94bcd2 : mode === "fog" ? 0xb9c4c4 : 0x87959c)
      .lerp(lowSunZenithColor, 1 - highSun)
      .getRGB(skyUniforms.bevZenithColor.value as THREE.Color, THREE.SRGBColorSpace);
    skyUniforms.bevZenithAmount.value = 0.85 * daylightStrength * smoothRange(solarElevation, 2, 16);
    // Fade fully into the background before the daytime dome switches off.
    skyUniforms.bevHazeAmount.value = THREE.MathUtils.lerp(
      1, THREE.MathUtils.lerp(0.08, hazeWash, daylightStrength), smoothRange(solarElevation, -1.2, 2),
    );

    const nightExposure = mode === "storm" ? 0.88 : mode === "rain" ? 0.92 : 0.98;
    renderer.toneMappingExposure = THREE.MathUtils.lerp(
      nightExposure,
      mode === "clear" ? 1.03 : mode === "cloudy" ? 1.0 : 0.84,
      daylightStrength,
    );
    hemisphere.intensity = THREE.MathUtils.lerp(
      0.86 - cloudAmount * 0.1,
      1.72 - cloudAmount * 0.5,
      daylightStrength,
    );
    hemisphere.color.set(isNight ? 0x8299b4 : mode === "rain" || mode === "storm" ? 0xd6d6d0 : 0xfff4e4);
    hemisphere.groundColor.set(isNight ? 0x3a2f28 : 0x9c8262);
    const sunVisibility = smoothRange(solarElevation, -5, 8) * (1 - cloudAmount * 0.64);
    waterSky.uWaterSun.value.set(sunDirection.x, sunDirection.y, sunDirection.z, sunVisibility);
    waterSky.uWaterDay.value = daylightStrength;
    waterSky.uWaterHaze.value.copy(blendedBackground);
    const daylightKey = (mode === "clear" ? 3.25 : mode === "cloudy" ? 2.3 : 0.72) * sunVisibility;
    // A readable game night still has a cool key light. Reuse the one shadowed
    // directional light as moonlight instead of adding costly local shadow lights.
    const moonVisibility = nightStrength * (1 - cloudAmount * 0.5);
    const moonlightKey = (mode === "storm" ? 0.72 : mode === "rain" ? 0.88 : 1.35) * moonVisibility;
    // Between sunset and true night the sun key has faded but the moon key has
    // not arrived yet, which left civil twilight — the best-looking hour of the
    // day — darker than midnight. Fill that gap with the scattered sky itself.
    const twilightKey = twilight * (mode === "storm" ? 0.45 : mode === "rain" ? 0.62 : 1.15) * (1 - cloudAmount * 0.4);
    sun.intensity = Math.max(daylightKey, moonlightKey, twilightKey);
    sunColor.set(0xff9d66).lerp(highSunColor, smoothRange(solarElevation, 2, 28));
    sunColor.lerp(overcastSunColor, clamp(cloudAmount * 0.48 + (raining ? 0.24 : 0), 0, 0.75));
    sunColor.lerp(seasonalLight, .19);
    sun.color.copy(moonColor).lerp(sunColor, daylightStrength);
    moonDirection.set(-sunDirection.x, 0.62, -sunDirection.z).normalize();
    sun.position.copy(moonDirection).lerp(sunDirection, daylightStrength).normalize().multiplyScalar(3_800);
    sun.target.position.set(0, 0, 0);
    skyFill.intensity = THREE.MathUtils.lerp(0.6, 0.52 + cloudAmount * 0.26, daylightStrength);
    // Shaded walls lean lavender against the warm sunlight.
    skyFill.color.set(isNight ? 0x4b637e : twilight > 0.35 ? 0xe0a488 : 0xb9bfe2);
    renderer.domElement.dataset.nightReadability = nightStrength.toFixed(3);

    nightGlow = 1 - daylightStrength;
    applyNightGlow();
    // Windows come on through dusk and fade out at dawn. Overcast and rain
    // scatter the glow, so the city reads slightly brighter through cloud.
    NIGHT_WINDOW_GLOW.value = (1 - daylightStrength) * (1.15 + cloudAmount * 0.35);
    // Street and path lights come on through dusk; fog spreads them a little.
    FOLIAGE_NIGHT.value = smoothRange(1 - daylightStrength, 0.25, 0.85) * (mode === "fog" ? 1.15 : 1);
    // Cloud shadows: a few fair-weather patches even on a clear day, more as
    // cover builds, fading out under full overcast (no sun left to block),
    // in fog, and after dark.
    const cloudCoverFraction = clamp(0.3 + cloudAmount * 0.45, 0.3, 0.75);
    CLOUD_SHADOW.z = 1 - cloudCoverFraction * 2;
    CLOUD_SHADOW.w = mode === "fog"
      ? 0
      : 0.68 * daylightStrength * (1 - 0.7 * smoothRange(cloudAmount, 0.78, 1)) * (raining ? 0.6 : 1);
    renderer.domElement.dataset.cloudShadow = `${CLOUD_SHADOW.z.toFixed(2)}/${CLOUD_SHADOW.w.toFixed(2)}`;
    // Leaf translucency needs a direct sun; cloud and rain flatten it.
    FOLIAGE_SUN.value.set(
      sunDirection.x,
      sunDirection.y,
      sunDirection.z,
      daylightStrength * (1 - cloudAmount * 0.6) * (raining ? 0.5 : 1),
    );

    // Each cloud shares a single material across its puffs.
    const tint = isNight ? 0x526773 : raining ? 0xa4b2b0 : 0xf0ece0;
    if (tint !== cloudTint) {
      cloudTint = tint;
      for (const cloud of clouds) {
        const puff = cloud.children[0];
        if (puff instanceof THREE.Mesh) puff.material.color.setHex(tint);
      }
    }
  };

  return {
    apply,
    setSeason(next: Season) { season = next; },
    readWind(target) {
      // windX/windZ already carry live speed and bearing for the rain streaks;
      // the bird rides the same air mass so the two always agree on screen.
      return target.set(windX, 0, windZ);
    },
    setSkyHour(hour) {
      skyHourOverride = hour;
      updateSky();
    },
    update(dt, anchor, paused, isoSpan = 0, altitude = anchor.y) {
      if (!paused && !reducedMotion) waterSky.uWaterTime.value += dt;
      // The map's roads, boats and traffic register their lights long after the
      // first sky update; without this they stay dark until the next one.
      const lights = scene.userData.nightGlowMaterials as THREE.MeshStandardMaterial[] | undefined;
      if (lights !== glowingMaterials || (lights?.length ?? 0) !== glowingCount) applyNightGlow();
      daylightRefreshClock -= dt;
      if (daylightRefreshClock <= 0) {
        daylightRefreshClock = 30;
        updateSky();
      }
      // Above the clouds there is nothing overhead to rain: the streaks thin
      // out as the bird climbs through the layer and stop at its top.
      const rainFade = rainBelowClouds(altitude);
      rain.visible = raining && rainFade > 0.002;
      droplets.visible = rain.visible;
      rainMaterial.opacity = rainOpacity * rainFade;
      dropletMaterial.uniforms.uOpacity.value = dropletOpacity * rainFade;
      const rainScale = isoSpan > 0 ? Math.max(1, (isoSpan * 1.9) / 300) : 1;
      rain.scale.setScalar(rainScale);
      droplets.scale.setScalar(rainScale);
      rain.position.copy(anchor);
      droplets.position.copy(anchor);
      // The star dome rides at the viewer's height. Left on the ground, its
      // lowest stars sink below eye level near the ceiling and show in front
      // of the far city.
      stars.position.copy(anchor);
      if (dt > 0 && !paused && rain.visible) {
        for (let index = 0; index < activeDrops; index++) {
          const drop = drops[index];
          drop.y -= drop.speed * dt;
          drop.x += windX * dt;
          drop.z += windZ * dt;
          if (drop.y < -48 || Math.abs(drop.x) > drop.radius || Math.abs(drop.z) > drop.radius) {
            drop.x = (random() - 0.5) * drop.radius * 2;
            drop.y = 145 + random() * 45;
            drop.z = (random() - 0.5) * drop.radius * 2;
          }
          const offset = index * 6;
          positions[offset] = drop.x;
          positions[offset + 1] = drop.y;
          positions[offset + 2] = drop.z;
          positions[offset + 3] = drop.x - windX * 0.16;
          positions[offset + 4] = drop.y + drop.length;
          positions[offset + 5] = drop.z - windZ * 0.16;
          const pointOffset = index * 3;
          dropletPositions[pointOffset] = drop.x;
          dropletPositions[pointOffset + 1] = drop.y + drop.length * 0.4;
          dropletPositions[pointOffset + 2] = drop.z;
        }
        // Draw ranges limit vertices, but WebGL also needs explicit upload ranges.
        rainPosition.clearUpdateRanges();
        rainPosition.addUpdateRange(0, activeDrops * 6);
        rainPosition.needsUpdate = true;
        dropletPosition.clearUpdateRanges();
        dropletPosition.addUpdateRange(0, activeDrops * 3);
        dropletPosition.needsUpdate = true;
      }

      const thunderWeather = mode === "rain" || mode === "storm";
      if (!paused && thunderWeather) {
        lightningClock -= dt;
        if (lightningClock <= 0) {
          lightningPulse = 1;
          lightning.position.set(
            anchor.x + (random() - 0.5) * 1_400,
            460 + random() * 280,
            anchor.z + (random() - 0.5) * 1_400,
          );
          const thunderStrength = mode === "storm" ? 0.38 + random() * 0.16 : 0.22 + random() * 0.14;
          const thunderDelay = mode === "storm" ? 1.4 + random() * 2.2 : 2.1 + random() * 2.8;
          onThunder(thunderStrength, thunderDelay);
          lightningClock = mode === "storm" ? 26 + random() * 28 : 48 + random() * 45;
        }
        lightningPulse = Math.max(0, lightningPulse - dt * 2.8);
        const softGlow = Math.sin(lightningPulse * Math.PI);
        lightning.intensity = lightningPulse > 0 ? softGlow * (mode === "storm" ? 1.8 : 0.95) : 0;
      } else {
        lightning.intensity = 0;
      }
      if (thunderActive !== (lightning.intensity > 0)) {
        thunderActive = lightning.intensity > 0;
        renderer.domElement.dataset.thunderActive = String(thunderActive);
      }
    },
    dispose() {
      scene.remove(rain, droplets, stars, lightning);
      rainGeometry.dispose();
      rainMaterial.dispose();
      dropletGeometry.dispose();
      dropletMaterial.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      lightning.dispose();
    },
  };
}
