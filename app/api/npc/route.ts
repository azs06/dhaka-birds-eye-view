import { isBirdId, type BirdId } from "../../flight/birds";
import {
  buildWildlifeDirectorPrompt,
  generateLocalWildlifeDirective,
  parseWildlifeDirectiveResponse,
} from "../../flight/npc-brain";
import {
  BIRD_BEHAVIORS,
  BIRD_CALL_TYPES,
  MAX_BIRD_LINES,
  MAX_BIRD_LINE_LENGTH,
  MAX_DIRECTOR_NESTS,
  MAX_SCENE_BIRDS,
  MAX_SCENE_EVENTS,
  NPC_SCENE_ACTIVITIES,
  NPC_SCENE_EVENT_KINDS,
  type BirdBehavior,
  type BirdCallType,
  type DirectiveSourceReason,
  type FlockEconomySnapshot,
  type NestSiteSnapshot,
  type NpcDirectorMemory,
  type NpcScene,
  type NpcSceneActivity,
  type NpcSceneBird,
  type NpcSceneEvent,
  type NpcSceneEventKind,
  type NpcWorldContext,
  type ResourceBag,
  type WildlifeDirective,
  NPC_CHAT_ENABLED,
} from "../../flight/npc-types";
import { BIRD_NICKNAMES, BIRD_PERSONALITIES } from "../../flight/npc-voices";

const AI_TIMEOUT_MS = 18_000;
const MAX_HERO_MESSAGE_LENGTH = 420;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_NESTS = MAX_DIRECTOR_NESTS;
const NO_STORE = { "Cache-Control": "no-store" };

// Best-effort upstream limiter. The Map lives in module scope, so it is per
// isolate: each Worker instance counts on its own and restarts reset it. A
// durable, global limit needs a Cloudflare rate-limit binding or a WAF rule.
const RATE_WINDOW_MS = 60_000;
const RATE_PER_CLIENT = 6;
const RATE_GLOBAL = 120;
const RATE_MAX_CLIENTS = 2_000;
const upstreamHitsByClient = new Map<string, number[]>();
let upstreamHitsGlobal: number[] = [];
let warnedRejectedBaseUrl = false;

type ServerProviderId = "deepseek" | "openrouter" | "gemini" | "openai" | "custom";

const PROVIDER_DEFAULTS: Record<ServerProviderId, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-flash" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "deepseek/deepseek-flash" },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4.1-mini" },
  custom: { baseUrl: "", model: "deepseek-flash" },
};

type ServerAiCredentials = {
  apiKey: string;
  baseUrl: string;
  model: string;
};

function readEnv(name: string): string {
  try {
    const value = typeof process !== "undefined" ? process.env?.[name] : undefined;
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

function normalizeModelId(baseUrl: string, rawModel: string): string {
  if (baseUrl.includes("api.deepseek.com") && /^deepseek-(?:v?4\.1-flash|chat)$/i.test(rawModel)) {
    return "deepseek-flash";
  }
  return rawModel;
}

// Strictly server-configured via environment variables / Cloudflare Worker secrets.
function readServerCredentials(): ServerAiCredentials | null {
  const explicitKey = readEnv("NPC_AI_API_KEY");
  const deepseekKey = readEnv("DEEPSEEK_API_KEY");
  const openrouterKey = readEnv("OPENROUTER_API_KEY");
  const geminiKey = readEnv("GEMINI_API_KEY");
  const openaiKey = readEnv("OPENAI_API_KEY");

  let provider: ServerProviderId = "deepseek";
  let apiKey = "";
  if (explicitKey) {
    apiKey = explicitKey;
    const configuredProvider = readEnv("NPC_AI_PROVIDER").toLowerCase();
    if (
      configuredProvider === "openrouter"
      || configuredProvider === "gemini"
      || configuredProvider === "openai"
      || configuredProvider === "custom"
      || configuredProvider === "deepseek"
    ) {
      provider = configuredProvider;
    }
  } else if (deepseekKey) {
    apiKey = deepseekKey;
    provider = "deepseek";
  } else if (openrouterKey) {
    apiKey = openrouterKey;
    provider = "openrouter";
  } else if (geminiKey) {
    apiKey = geminiKey;
    provider = "gemini";
  } else if (openaiKey) {
    apiKey = openaiKey;
    provider = "openai";
  }

  if (!apiKey) return null;

  const defaults = PROVIDER_DEFAULTS[provider];
  const baseUrl = readEnv("NPC_AI_BASE_URL") || defaults.baseUrl;
  const model = normalizeModelId(baseUrl, readEnv("NPC_AI_MODEL") || defaults.model);
  return { apiKey, baseUrl, model };
}

function normalizeEndpointUrl(rawBaseUrl: string): string | null {
  const trimmed = rawBaseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const isLocalhost = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalhost)) {
    return null;
  }
  if (!isLocalhost) {
    if (
      host === "0.0.0.0"
      || host === "::1"
      || host.startsWith("169.254.")
      || host.startsWith("10.")
      || host.startsWith("192.168.")
      || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)
      || host.endsWith(".internal")
      || host.endsWith(".local")
    ) {
      return null;
    }
  }
  const path = parsed.pathname.replace(/\/+$/, "");
  if (path.endsWith("/chat/completions")) {
    return parsed.toString();
  }
  return `${parsed.origin}${path}/chat/completions`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteIn(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function intIn(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(finiteIn(value, fallback, min, max));
}

/** Prompt-bound text: control characters and line breaks become spaces, quotes are softened. */
function promptText(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== "string") return fallback;
  return value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/"/g, "'")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLength);
}

function sanitizeBag(raw: unknown): ResourceBag {
  const bag = isRecord(raw) ? raw : {};
  return {
    food: intIn(bag.food, 0, 0, 99),
    twigs: intIn(bag.twigs, 0, 0, 99),
    shinies: intIn(bag.shinies, 0, 0, 99),
  };
}

function sanitizeNest(raw: Record<string, unknown>): NestSiteSnapshot {
  return {
    nestId: promptText(raw.nestId, "", 40),
    areaName: promptText(raw.areaName, "", 40),
    twigs: intIn(raw.twigs, 0, 0, 999),
    nextLevelTwigs: intIn(raw.nextLevelTwigs, 0, 0, 999),
    level: intIn(raw.level, 1, 1, 5),
    builders: intIn(raw.builders, 0, 0, 999),
    worldX: finiteIn(raw.worldX, 0, -1e6, 1e6),
    worldZ: finiteIn(raw.worldZ, 0, -1e6, 1e6),
    distance: finiteIn(raw.distance, 0, -1e6, 1e6),
    bearing: finiteIn(raw.bearing, 0, -1e6, 1e6),
  };
}

function sanitizeEconomy(raw: unknown): FlockEconomySnapshot | undefined {
  if (!isRecord(raw)) return undefined;
  const nests = Array.isArray(raw.nests)
    ? raw.nests.slice(0, MAX_NESTS).filter(isRecord).map(sanitizeNest)
    : [];
  return {
    heroBag: sanitizeBag(raw.heroBag),
    flockBag: sanitizeBag(raw.flockBag),
    nests,
    totalTrades: intIn(raw.totalTrades, 0, 0, 9_999),
    totalGifts: intIn(raw.totalGifts, 0, 0, 9_999),
    averageEnergy: finiteIn(raw.averageEnergy, 80, 0, 100),
  };
}

const VALID_BEHAVIORS = new Set<string>(BIRD_BEHAVIORS);
const VALID_CALLS = new Set<string>(BIRD_CALL_TYPES);
const VALID_PERSONALITIES = new Set<string>(BIRD_PERSONALITIES);
const VALID_SCENE_ACTIVITIES = new Set<string>(NPC_SCENE_ACTIVITIES);
const VALID_SCENE_EVENTS = new Set<string>(NPC_SCENE_EVENT_KINDS);
/** The flyable world is about ±12.3 km by ±14.8 km (FLIGHT_EXTENT in app/world/geo.ts). */
const MAX_WORLD_METRES = 20_000;
/** Raw array entries scanned before giving up, so junk-padded arrays cost little. */
const MAX_SCENE_SCAN = 32;
const MAX_MEMORY_SECONDS = 3_600;

/**
 * A scene bird's name must be one of its species' nicknames, in either locale, optionally with the
 * flock's overflow number ("Kalu 2", "কালু ২"). Free text never reaches the prompt from here.
 */
function isKnownNickname(birdId: BirdId, name: string): boolean {
  const match = name.match(/^(.*?)(?: ([1-9]|[১-৯]))?$/u);
  const base = match?.[1] ?? name;
  return BIRD_NICKNAMES[birdId].some(([en, bn]) => en === base || bn === base);
}

function sanitizeSceneBird(raw: Record<string, unknown>): NpcSceneBird | null {
  const ref = typeof raw.ref === "string" ? raw.ref : "";
  if (!/^b\d{1,3}$/.test(ref)) return null;
  if (typeof raw.birdId !== "string" || !isBirdId(raw.birdId)) return null;
  const birdId = raw.birdId;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > 24 || !isKnownNickname(birdId, name)) return null;
  if (typeof raw.personality !== "string" || !VALID_PERSONALITIES.has(raw.personality)) return null;
  if (typeof raw.activity !== "string" || !VALID_SCENE_ACTIVITIES.has(raw.activity)) return null;
  return {
    ref,
    name,
    birdId,
    personality: raw.personality,
    activity: raw.activity as NpcSceneActivity,
    distance: Math.round(finiteIn(raw.distance, 2_000, 0, 2_000)),
    inView: raw.inView === true,
  };
}

function sanitizeScene(raw: unknown): NpcScene | undefined {
  if (!isRecord(raw)) return undefined;
  const birds: NpcSceneBird[] = [];
  const refs = new Set<string>();
  if (Array.isArray(raw.birds)) {
    for (const entry of raw.birds.slice(0, MAX_SCENE_SCAN)) {
      if (birds.length >= MAX_SCENE_BIRDS) break;
      if (!isRecord(entry)) continue;
      const bird = sanitizeSceneBird(entry);
      if (!bird || refs.has(bird.ref)) continue;
      refs.add(bird.ref);
      birds.push(bird);
    }
  }
  const events: NpcSceneEvent[] = [];
  if (Array.isArray(raw.events)) {
    for (const entry of raw.events.slice(0, MAX_SCENE_SCAN)) {
      if (events.length >= MAX_SCENE_EVENTS) break;
      if (!isRecord(entry) || typeof entry.kind !== "string" || !VALID_SCENE_EVENTS.has(entry.kind)) continue;
      const event: NpcSceneEvent = {
        kind: entry.kind as NpcSceneEventKind,
        secondsAgo: Math.round(finiteIn(entry.secondsAgo, 600, 0, 600)),
      };
      // An event may only point at a bird we kept; anything else loses the ref, not the event.
      if (typeof entry.ref === "string" && refs.has(entry.ref)) event.ref = entry.ref;
      events.push(event);
    }
  }
  return { birds, events };
}

function sanitizeMemory(raw: unknown): NpcDirectorMemory | undefined {
  if (!isRecord(raw)) return undefined;
  const behaviors: NpcDirectorMemory["behaviors"] = {};
  if (isRecord(raw.behaviors)) {
    for (const [birdId, behavior] of Object.entries(raw.behaviors)) {
      if (isBirdId(birdId) && typeof behavior === "string" && VALID_BEHAVIORS.has(behavior)) {
        behaviors[birdId] = behavior as BirdBehavior;
      }
    }
  }
  let plan: NpcDirectorMemory["plan"] = null;
  if (isRecord(raw.plan)) {
    const { initiator, callType, activity } = raw.plan;
    if (
      typeof initiator === "string" && isBirdId(initiator)
      && typeof callType === "string" && VALID_CALLS.has(callType)
      && typeof activity === "string" && VALID_BEHAVIORS.has(activity)
    ) {
      plan = { initiator, callType: callType as BirdCallType, activity: activity as BirdBehavior };
    }
  }
  const lastLines = Array.isArray(raw.lastLines)
    ? raw.lastLines
      .slice(0, MAX_BIRD_LINES)
      .map((line) => promptText(line, "", MAX_BIRD_LINE_LENGTH))
      .filter((line) => line.length > 0)
    : [];
  return {
    secondsAgo: Math.round(finiteIn(raw.secondsAgo, 0, 0, MAX_MEMORY_SECONDS)),
    source: raw.source === "model" ? "model" : "local",
    behaviors,
    plan,
    lastLines,
  };
}

function sanitizeWorldContext(rawInput: unknown): NpcWorldContext {
  const raw = isRecord(rawInput) ? rawInput : {};
  const recentCall = raw.recentHeroCall;
  const recentHeroCall: BirdCallType | null =
    recentCall === "gather" || recentCall === "soar" || recentCall === "share" || recentCall === "play" || recentCall === "roost"
      ? recentCall
      : null;
  const hasHeroPosition = typeof raw.heroX === "number" && Number.isFinite(raw.heroX)
    && typeof raw.heroZ === "number" && Number.isFinite(raw.heroZ);

  return {
    ...(hasHeroPosition
      ? {
          heroX: finiteIn(raw.heroX, 0, -MAX_WORLD_METRES, MAX_WORLD_METRES),
          heroZ: finiteIn(raw.heroZ, 0, -MAX_WORLD_METRES, MAX_WORLD_METRES),
        }
      : {}),
    scene: sanitizeScene(raw.scene),
    memory: sanitizeMemory(raw.memory),
    locale: raw.locale === "bn" ? "bn" : "en",
    playerBird: typeof raw.playerBird === "string" && isBirdId(raw.playerBird) ? raw.playerBird : "crow",
    area: promptText(raw.area, "Hatirjheel Lake", 80),
    nearestLandmark: promptText(raw.nearestLandmark, "", 80),
    altitude: finiteIn(raw.altitude, 120, -100, 5_000),
    speed: finiteIn(raw.speed, 40, 0, 400),
    verticalSpeed: finiteIn(raw.verticalSpeed, 0, -150, 150),
    resting: Boolean(raw.resting),
    waterNearby: finiteIn(raw.waterNearby, 0, 0, 1),
    wooded: Boolean(raw.wooded),
    weatherMode: promptText(raw.weatherMode, "clear", 24),
    weatherLabel: promptText(raw.weatherLabel, "Clear", 40),
    temperature: finiteIn(raw.temperature, 30, -30, 60),
    windSpeed: finiteIn(raw.windSpeed, 10, 0, 300),
    skyPreset: promptText(raw.skyPreset, "live", 24),
    isDay: raw.isDay !== false,
    economy: sanitizeEconomy(raw.economy),
    recentHeroCall,
  };
}

function sanitizeTargetSpecies(value: unknown): BirdId | "all" {
  return typeof value === "string" && isBirdId(value) ? value : "all";
}

function clientKeyFor(request: Request): string {
  const cfIp = request.headers.get("CF-Connecting-IP")?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  const forwarded = request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  return "unknown";
}

/** Records one upstream model call if the per-client and per-isolate budgets allow it. */
function takeUpstreamSlot(clientKey: string, now = Date.now()): boolean {
  const cutoff = now - RATE_WINDOW_MS;
  upstreamHitsGlobal = upstreamHitsGlobal.filter((at) => at > cutoff);
  if (upstreamHitsGlobal.length >= RATE_GLOBAL) return false;

  const recent = (upstreamHitsByClient.get(clientKey) ?? []).filter((at) => at > cutoff);
  if (recent.length >= RATE_PER_CLIENT) {
    upstreamHitsByClient.set(clientKey, recent);
    return false;
  }

  recent.push(now);
  // Re-insert so Map order tracks recency; the oldest clients are evicted first.
  upstreamHitsByClient.delete(clientKey);
  upstreamHitsByClient.set(clientKey, recent);
  upstreamHitsGlobal.push(now);

  if (upstreamHitsByClient.size > RATE_MAX_CLIENTS) {
    for (const [key, hits] of upstreamHitsByClient) {
      if (hits.every((at) => at <= cutoff)) upstreamHitsByClient.delete(key);
    }
    for (const key of upstreamHitsByClient.keys()) {
      if (upstreamHitsByClient.size <= RATE_MAX_CLIENTS) break;
      upstreamHitsByClient.delete(key);
    }
  }
  return true;
}

/** Reads at most MAX_BODY_BYTES; returns null when the body is larger. */
async function readCappedBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

function isCrossOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true;
  }
}

function localDirectiveResponse(
  worldContext: NpcWorldContext,
  heroMessage: string | undefined,
  targetSpecies: BirdId | "all",
  sourceReason: DirectiveSourceReason,
) {
  const directive: WildlifeDirective = {
    ...generateLocalWildlifeDirective(worldContext, heroMessage, targetSpecies),
    source: "local",
    sourceReason,
  };
  return Response.json(directive, { headers: NO_STORE });
}

async function callOpenAiCompatible({
  endpoint,
  apiKey,
  model,
  messages,
  maxTokens,
  useJsonFormat,
}: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: "system" | "user"; content: string }>;
  maxTokens: number;
  useJsonFormat: boolean;
}): Promise<{ ok: true; content: string } | { ok: false; status: number; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: 0.78,
      max_tokens: maxTokens,
    };
    if (useJsonFormat) {
      body.response_format = { type: "json_object" };
    }
    if (endpoint.includes("api.deepseek.com")) {
      body.thinking = { type: "disabled" };
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (endpoint.includes("openrouter.ai")) {
      headers["X-Title"] = "Bird's Eye View — Fly over Dhaka";
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const errObj = payload?.error as Record<string, unknown> | string | undefined;
      const errMessage = typeof errObj === "string"
        ? errObj
        : typeof errObj?.message === "string"
          ? errObj.message
          : `Provider returned HTTP ${response.status}`;
      return { ok: false, status: response.status, error: errMessage.slice(0, 220) };
    }

    const choices = Array.isArray(payload?.choices) ? payload.choices : [];
    const first = choices[0] as Record<string, unknown> | undefined;
    const msg = first?.message as Record<string, unknown> | undefined;
    const content = typeof msg?.content === "string" ? msg.content : "";
    if (!content.trim()) {
      return { ok: false, status: 502, error: "Empty response" };
    }
    return { ok: true, content };
  } catch (error) {
    const message = error instanceof DOMException && error.name === "AbortError"
      ? "Timed out"
      : error instanceof Error
        ? error.message
        : "Request failed";
    return { ok: false, status: 504, error: message.slice(0, 220) };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  // Never expose API keys, provider names, or model identifiers to public clients.
  return Response.json({ ok: true }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (isCrossOrigin(request)) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: NO_STORE });
  }

  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Request body too large" }, { status: 413, headers: NO_STORE });
  }
  const text = await readCappedBody(request);
  if (text === null) {
    return Response.json({ error: "Request body too large" }, { status: 413, headers: NO_STORE });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(text);
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE });
  }
  if (!isRecord(parsedBody)) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE });
  }
  const body = parsedBody;

  // With chat off a message request is answered as a plain director tick: its text never reaches the prompt.
  const mode = NPC_CHAT_ENABLED && body.mode === "message" ? "message" : "direct";
  const worldContext = sanitizeWorldContext(body.worldContext);
  const heroMessage = mode === "message" && typeof body.message === "string"
    ? body.message.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").trim().slice(0, MAX_HERO_MESSAGE_LENGTH)
    : undefined;
  const targetSpecies = sanitizeTargetSpecies(body.targetSpecies);

  const serverCreds = readServerCredentials();
  if (!serverCreds) {
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies, "no_key");
  }

  const endpoint = normalizeEndpointUrl(serverCreds.baseUrl);
  if (!endpoint) {
    if (!warnedRejectedBaseUrl) {
      warnedRejectedBaseUrl = true;
      console.warn("[npc] configured AI base URL rejected (needs https on a public host); using local directives");
    }
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies, "bad_base_url");
  }

  const clientKey = clientKeyFor(request);
  if (!takeUpstreamSlot(clientKey)) {
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies, "rate_limited");
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [
    { role: "system", content: buildWildlifeDirectorPrompt(worldContext, heroMessage, targetSpecies) },
    {
      role: "user",
      content: heroMessage
        ? "The hero has spoken (see THE HERO JUST SPOKE). Decide how the birds near it react, as JSON only."
        : "Decide what the wild birds near the hero do next, given the situation above, as JSON only.",
    },
  ];

  // A cut-off answer is unparseable. At the prompt's caps a full answer carries ~850 characters
  // of free text plus ~1,300 of JSON (~350 tokens): ~570 tokens in English, but Bengali can cost
  // close to a token per character on some tokenizers, so the Bengali budget gets headroom.
  const maxTokens = worldContext.locale === "bn" ? 1_400 : 1_024;
  let aiCall = await callOpenAiCompatible({
    endpoint,
    apiKey: serverCreds.apiKey,
    model: serverCreds.model,
    messages,
    maxTokens,
    useJsonFormat: true,
  });

  if (
    !aiCall.ok
    && aiCall.status === 400
    && /response_format|json_object/i.test(aiCall.error)
    && takeUpstreamSlot(clientKey)
  ) {
    aiCall = await callOpenAiCompatible({
      endpoint,
      apiKey: serverCreds.apiKey,
      model: serverCreds.model,
      messages,
      maxTokens,
      useJsonFormat: false,
    });
  }

  if (!aiCall.ok) {
    // Never log the API key or the request body; the error text is already truncated,
    // and some providers echo the bearer token back in auth errors.
    console.warn("[npc] upstream failed", {
      status: aiCall.status,
      error: aiCall.error.replaceAll(serverCreds.apiKey, "[redacted]"),
      model: serverCreds.model,
    });
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies, "upstream_error");
  }

  const result: WildlifeDirective = parseWildlifeDirectiveResponse(
    aiCall.content,
    worldContext,
    heroMessage,
    targetSpecies,
  );
  return Response.json(result, { headers: NO_STORE });
}
