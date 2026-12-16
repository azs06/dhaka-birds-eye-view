import { isBirdId, type BirdId } from "../../flight/birds";
import {
  buildWildlifeDirectorPrompt,
  generateLocalWildlifeDirective,
  parseWildlifeDirectiveResponse,
} from "../../flight/npc-brain";
import type {
  BirdCallType,
  FlockEconomySnapshot,
  NestSiteSnapshot,
  NpcWorldContext,
  ResourceBag,
  WildlifeDirective,
} from "../../flight/npc-types";

const AI_TIMEOUT_MS = 18_000;
const MAX_HERO_MESSAGE_LENGTH = 420;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_NESTS = 8;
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

function sanitizeWorldContext(rawInput: unknown): NpcWorldContext {
  const raw = isRecord(rawInput) ? rawInput : {};
  const recentCall = raw.recentHeroCall;
  const recentHeroCall: BirdCallType | null =
    recentCall === "gather" || recentCall === "soar" || recentCall === "share" || recentCall === "play" || recentCall === "roost"
      ? recentCall
      : null;

  return {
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
) {
  return Response.json(generateLocalWildlifeDirective(worldContext, heroMessage, targetSpecies), {
    headers: NO_STORE,
  });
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

  const mode = body.mode === "message" ? "message" : "direct";
  const worldContext = sanitizeWorldContext(body.worldContext);
  const heroMessage = mode === "message" && typeof body.message === "string"
    ? body.message.trim().slice(0, MAX_HERO_MESSAGE_LENGTH)
    : undefined;
  const targetSpecies = sanitizeTargetSpecies(body.targetSpecies);

  const serverCreds = readServerCredentials();
  if (!serverCreds) {
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies);
  }

  const endpoint = normalizeEndpointUrl(serverCreds.baseUrl);
  if (!endpoint) {
    if (!warnedRejectedBaseUrl) {
      warnedRejectedBaseUrl = true;
      console.warn("[npc] configured AI base URL rejected (needs https on a public host); using local directives");
    }
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies);
  }

  const clientKey = clientKeyFor(request);
  if (!takeUpstreamSlot(clientKey)) {
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies);
  }

  const messages: Array<{ role: "system" | "user"; content: string }> = [
    { role: "system", content: buildWildlifeDirectorPrompt(worldContext, heroMessage, targetSpecies) },
    {
      role: "user",
      content: heroMessage
        ? `The Hero bird says: "${heroMessage}". Decide freely how the Dhaka flocks react, communicate, trade, or fly together.`
        : "Choose an emergent, peaceful flock plan & economic activity for Dhaka's birds right now.",
    },
  ];

  let aiCall = await callOpenAiCompatible({
    endpoint,
    apiKey: serverCreds.apiKey,
    model: serverCreds.model,
    messages,
    maxTokens: 1_024,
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
      maxTokens: 1_024,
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
    return localDirectiveResponse(worldContext, heroMessage, targetSpecies);
  }

  const result: WildlifeDirective = parseWildlifeDirectiveResponse(
    aiCall.content,
    worldContext,
    heroMessage,
    targetSpecies,
  );
  return Response.json(result, { headers: NO_STORE });
}
