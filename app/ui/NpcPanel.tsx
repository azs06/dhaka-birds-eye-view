import { type FormEvent, type ReactNode, useState } from "react";
import { BIRDS, type BirdId } from "../flight/birds";
import {
  BIRD_CALL_TYPES,
  type BirdBehavior,
  type BirdCallType,
  type FlockDensity,
  type FlockEconomySnapshot,
  type FlockFeedEvent,
  type NestSiteSnapshot,
  type NpcBirdSnapshot,
  type NpcFlockSettings,
  type WildlifeDirective,
  NPC_CHAT_ENABLED,
} from "../flight/npc-types";
import { type Locale, type Strings, fill, localDigits, placeName } from "../i18n";
import { BirdGlyph, HudIcon } from "./HudIcon";
import type { HudOpen } from "./panel-types";

const DENSITY_OPTIONS: FlockDensity[] = ["calm", "lively", "rich"];
/** Nests listed in the nests tab, nearest first. */
const NEST_LIST_LIMIT = 5;

type NpcPanelProps = {
  locale: Locale;
  t: Strings;
  hudOpen: HudOpen;
  touchDevice: boolean;
  panelHead: (title: string) => ReactNode;
  sheetNote: ReactNode;
  settings: NpcFlockSettings;
  updateSettings: (patch: Partial<NpcFlockSettings>) => void;
  snapshots: NpcBirdSnapshot[];
  economy: FlockEconomySnapshot;
  feed: FlockFeedEvent[];
  nearbyCount: number;
  directive: WildlifeDirective;
  directing: boolean;
  sendingText: boolean;
  emitHeroCall: (callType: BirdCallType) => void;
  sendHeroText: (text: string, targetSpecies?: BirdId | "all") => Promise<void>;
  refreshDirective: (recordFeed?: boolean) => Promise<void>;
};

export function NpcPanel({
  locale, t, hudOpen, touchDevice, panelHead, sheetNote,
  settings, updateSettings, snapshots, economy, feed, nearbyCount,
  directive, directing, sendingText, emitHeroCall, sendHeroText, refreshDirective,
}: NpcPanelProps) {
  const [tab, setTab] = useState<"sky" | "nests">("sky");
  const [draft, setDraft] = useState("");
  const [targetSpecies, setTargetSpecies] = useState<BirdId | "all">("all");

  const behaviorLabel = (behavior: BirdBehavior) => {
    switch (behavior) {
      case "flock_player": return t.npcBehaviorFlock;
      case "soar_thermal": return t.npcBehaviorThermal;
      case "forage_food": return t.npcBehaviorForage;
      case "gather_twigs": return t.npcBehaviorTwigs;
      case "collect_shinies": return t.npcBehaviorShinies;
      case "share_trade": return t.npcBehaviorTrade;
      case "skim_water": return t.npcBehaviorSkim;
      case "aerial_play": return t.npcBehaviorSwoop;
      case "roost_perch": return t.npcBehaviorRoost;
      case "scatter_evade": return t.npcBehaviorScatter;
      case "migrate_stream": return t.npcBehaviorStream;
    }
  };

  const callLabel = (callType: BirdCallType) => {
    switch (callType) {
      case "gather": return t.npcCallGather;
      case "soar": return t.npcCallSoar;
      case "share": return t.npcCallShare;
      case "play": return t.npcCallPlay;
      case "roost": return t.npcCallRoost;
    }
  };

  const densityLabel = (density: FlockDensity) => (
    density === "calm" ? t.npcDensityCalm : density === "rich" ? t.npcDensityRich : t.npcDensityLively
  );

  const headings = t.compassPoints.split(",");
  const compassFor = (bearingRad: number) => headings[Math.round(bearingRad / (Math.PI / 4)) % 8] ?? "";

  const formatDist = (metres: number) => (
    metres < 1_000
      ? fill(t.perchRange, { distance: localDigits(locale, Math.max(10, Math.round(metres / 10) * 10)) })
      : `${localDigits(locale, (metres / 1_000).toFixed(1))} ${t.unitKm}`
  );

  const countsBySpecies = new Map<BirdId, { total: number; perched: number }>();
  for (const snap of snapshots) {
    const entry = countsBySpecies.get(snap.birdId) ?? { total: 0, perched: 0 };
    entry.total++;
    if (snap.perched) entry.perched++;
    countsBySpecies.set(snap.birdId, entry);
  }

  // The city has a couple of dozen nests: the panel lists only the nearest few.
  const sortedNests: NestSiteSnapshot[] = [...economy.nests]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, NEST_LIST_LIMIT);
  const nearestNest = sortedNests[0];
  const observation = locale === "bn" ? directive.observationBn : directive.observationEn;
  // Who is steering the birds: the AI director, or the built-in rules (and why).
  const fromModel = directive.source === "model";
  const sourceTitle = fromModel ? t.npcSourceModelTitle : (() => {
    switch (directive.sourceReason) {
      case "no_key": return t.npcSourceNoKey;
      case "bad_base_url": return t.npcSourceBadUrl;
      case "rate_limited": return t.npcSourceRateLimited;
      case "upstream_error": return t.npcSourceUpstream;
      case "parse_failed": return t.npcSourceParseFailed;
      default: return t.npcSourceLocalTitle;
    }
  })();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.trim() || sendingText) return;
    const text = draft;
    setDraft("");
    void sendHeroText(text, targetSpecies);
  };

  const quickIdeas = [
    t.npcIdeaTrade,
    t.npcIdeaNest,
    t.npcIdeaPlay,
    t.npcIdeaFree,
  ];

  const renderNestRow = (nest: NestSiteSnapshot, compact = false) => {
    const pct = nest.level >= 5
      ? 100
      : Math.min(100, Math.round((nest.twigs / Math.max(1, nest.nextLevelTwigs)) * 100));
    return (
      <div key={nest.nestId} className={`npc-nest-item${compact ? " compact" : ""}`}>
        <div className="npc-nest-top">
          <span className="npc-nest-name">
            <HudIcon name="nest" />
            <b>{placeName(locale, nest.areaName)}</b>
            <em className="npc-nest-lv num">{fill(t.npcNestLevel, { level: localDigits(locale, nest.level) })}</em>
          </span>
          <span className="npc-nest-loc num">
            {formatDist(nest.distance)} · {compassFor(nest.bearing)}
          </span>
        </div>
        <div className="npc-nest-bar-row">
          <div className="npc-nest-track" aria-hidden="true">
            <i style={{ width: `${pct}%` }} />
          </div>
          <span className="npc-nest-prog num">
            {nest.level >= 5
              ? t.npcNestMax
              : `${localDigits(locale, nest.twigs)}/${localDigits(locale, nest.nextLevelTwigs)}`}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className={`hud-w hud-npc${hudOpen === "npc" ? " open" : ""}`}>
      <div className="hud-panel npc-panel" id="hud-npc" role="dialog" aria-label={t.npcTitle}>
        {touchDevice && <div className="sheet-grab" aria-hidden="true" />}
        {panelHead(t.npcTitle)}
        {sheetNote}

        <div className="npc-tab-bar">
          <div className="hud-seg npc-tabs" role="tablist" aria-label={t.npcTitle}>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "sky"}
              className={tab === "sky" ? "selected" : ""}
              onClick={() => setTab("sky")}
            >
              {t.npcTabSky}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "nests"}
              className={tab === "nests" ? "selected" : ""}
              onClick={() => setTab("nests")}
            >
              {t.npcTabNests}
            </button>
          </div>
          <span className="npc-sky-pill num">
            {fill(t.npcNearbyCount, {
              nearby: localDigits(locale, nearbyCount),
              total: localDigits(locale, snapshots.length),
            })}
          </span>
        </div>

        {tab === "sky" && settings.npcsVisible && (
          <>
            {/* Compact Resource Strip + Nearest Nest Indicator */}
            <div className="npc-surface">
              <div className="npc-res-strip">
                <div className="npc-res-cell">
                  <small>{t.npcResFood}</small>
                  <strong className="num">{localDigits(locale, economy.heroBag.food)}</strong>
                  <span className="num">{fill(t.npcFlockPool, { count: localDigits(locale, economy.flockBag.food) })}</span>
                </div>
                <i className="npc-vdiv" aria-hidden="true" />
                <div className="npc-res-cell">
                  <small>{t.npcResTwigs}</small>
                  <strong className="num">{localDigits(locale, economy.heroBag.twigs)}</strong>
                  <span className="num">{fill(t.npcFlockPool, { count: localDigits(locale, economy.flockBag.twigs) })}</span>
                </div>
                <i className="npc-vdiv" aria-hidden="true" />
                <div className="npc-res-cell">
                  <small>{t.npcResShinies}</small>
                  <strong className="num">{localDigits(locale, economy.heroBag.shinies)}</strong>
                  <span className="num">{fill(t.npcFlockPool, { count: localDigits(locale, economy.flockBag.shinies) })}</span>
                </div>
              </div>
              {nearestNest && (
                <>
                  <div className="npc-hdiv" />
                  {renderNestRow(nearestNest, true)}
                </>
              )}
            </div>

            {/* Hero Bird Calls (1-5) */}
            <div className="npc-calls-row" role="group" aria-label={t.npcCallsTitle}>
              {BIRD_CALL_TYPES.map((callType, idx) => (
                <button
                  key={callType}
                  type="button"
                  className={`npc-call-chip call-${callType}`}
                  onClick={() => emitHeroCall(callType)}
                >
                  <span className="npc-call-top">
                    <i className="npc-call-dot" aria-hidden="true" />
                    {!touchDevice && <kbd lang="en">{idx + 1}</kbd>}
                  </span>
                  <span>{callLabel(callType)}</span>
                </button>
              ))}
            </div>

            {/* Hero Text Communication (off while NPC_CHAT_ENABLED is false) */}
            {NPC_CHAT_ENABLED && (
            <div className="npc-surface">
              <div className="npc-row-head">
                <span className="npc-subhead">{t.npcHeroMessageTitle}</span>
                <select
                  aria-label={t.npcTargetSelect}
                  value={targetSpecies}
                  onChange={(event) => setTargetSpecies(event.target.value as BirdId | "all")}
                >
                  <option value="all">{t.npcTargetAll}</option>
                  {BIRDS.map((b) => (
                    <option key={b.id} value={b.id}>{t[b.name]}</option>
                  ))}
                </select>
              </div>
              <form className="npc-form" onSubmit={handleSubmit}>
                <input
                  type="text"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={t.npcHeroPlaceholder}
                  maxLength={360}
                  disabled={sendingText}
                />
                <button type="submit" className="npc-send" disabled={sendingText || !draft.trim()} aria-label={t.npcSend}>
                  <HudIcon name="send" />
                </button>
              </form>
              <div className="npc-ideas">
                {quickIdeas.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    className="npc-idea-chip"
                    disabled={sendingText}
                    onClick={() => void sendHeroText(idea, targetSpecies)}
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
            )}

            {/* Flock Activity Stream */}
            <div className="npc-surface">
              <div className="npc-row-head">
                <span className="npc-subhead">{t.npcLiveFeedTitle}</span>
                <span className="npc-row-tools">
                  <span className={`npc-source-tag${fromModel ? " model" : ""}`} title={sourceTitle}>
                    {fromModel ? t.npcSourceModel : t.npcSourceLocal}
                  </span>
                  <button
                    type="button"
                    className="npc-ghost-btn"
                    disabled={directing}
                    onClick={() => void refreshDirective(true)}
                  >
                    {directing ? t.npcUpdating : t.npcRefresh}
                  </button>
                </span>
              </div>
              <p className="npc-observation">{observation}</p>
              {feed.length > 0 && (
                <div className="npc-feed-list" aria-live="polite">
                  {feed.slice(0, 4).map((item) => (
                    <div key={item.eventId} className="npc-feed-row">
                      <span className={`npc-feed-badge ${item.actor}`}>{item.title}</span>
                      <p>{item.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {(tab === "nests" || !settings.npcsVisible) && (
          <>
            {settings.npcsVisible && (
              <>
                <div className="npc-surface">
                  <div className="npc-row-head">
                    <span className="npc-subhead">{t.npcNestsHeading}</span>
                    <span className="npc-meta-note num">
                      {fill(t.npcTradesCount, {
                        trades: localDigits(locale, economy.totalTrades + economy.totalGifts),
                        energy: localDigits(locale, economy.averageEnergy),
                      })}
                    </span>
                  </div>
                  <div className="npc-nests-list">
                    {sortedNests.map((nest) => renderNestRow(nest, false))}
                  </div>
                </div>

                <div className="npc-surface">
                  <span className="npc-subhead">{t.npcSpeciesHeading}</span>
                  <div className="npc-species-list">
                    {BIRDS.map((bird) => {
                      const stats = countsBySpecies.get(bird.id);
                      const dir = directive.directives[bird.id];
                      const intent = locale === "bn" ? dir.intentNoteBn : dir.intentNoteEn;
                      return (
                        <div key={bird.id} className="npc-species-row">
                          <BirdGlyph bird={bird} />
                          <span className="npc-species-name">{t[bird.name]}</span>
                          <span className="npc-species-behavior">
                            {intent || (stats && stats.perched > 0 && stats.perched === stats.total
                              ? t.npcBehaviorRoost
                              : behaviorLabel(dir.behavior))}
                          </span>
                          <span className="npc-species-count num">
                            {localDigits(locale, stats?.total ?? 0)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <div className="npc-surface">
              <button
                type="button"
                className="hud-row"
                role="switch"
                aria-checked={settings.npcsVisible}
                onClick={() => updateSettings({ npcsVisible: !settings.npcsVisible })}
              >
                <span>{t.npcShowFlock}</span>
                <span className={`hud-toggle${settings.npcsVisible ? " on" : ""}`} aria-hidden="true" />
              </button>
              {settings.npcsVisible && (
                <>
                  <div className="hud-label first">{t.npcDensityLabel}</div>
                  <div className="hud-seg three" role="group" aria-label={t.npcDensityLabel}>
                    {DENSITY_OPTIONS.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={settings.density === option ? "selected" : ""}
                        aria-pressed={settings.density === option}
                        onClick={() => updateSettings({ density: option })}
                      >
                        {densityLabel(option)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
