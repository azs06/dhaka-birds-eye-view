import { type Dispatch, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject, type SetStateAction } from "react";
import { duskPainting, SKY_PRESETS, type SkyPreset } from "../atmosphere/sky";
import { BIRDS, type Bird, type BirdId } from "../flight/birds";
import { type Strings, type Locale, STRINGS, fill, placeName } from "../i18n";
import { LAUNCH_SITES } from "../world/landmark-data";
import { type HudIconName, BirdGlyph, HudIcon } from "./HudIcon";
import { BirdOption, MenuOption } from "./MenuOptions";
import type { MenuId, MenuOpen, MenuTileId } from "./panel-types";

type TakeOffMenuProps = {
  takeOffTileRef: RefObject<HTMLButtonElement | null>;
  birdTileRef: RefObject<HTMLButtonElement | null>;
  siteTileRef: RefObject<HTMLButtonElement | null>;
  skyTileRef: RefObject<HTMLButtonElement | null>;
  menuListRefs: RefObject<Record<MenuId, HTMLDivElement | null>>;
  menuFocusIntentRef: RefObject<"selected" | "first" | "last" | null>;
  locale: Locale;
  t: Strings;
  birdId: BirdId;
  titleBeat: "menu" | "title";
  menuOpen: MenuOpen;
  setMenuOpen: Dispatch<SetStateAction<MenuOpen>>;
  touchDevice: boolean;
  launchSiteId: string | null;
  skyPresetId: string;
  focusMenuTile: (tile: MenuTileId) => void;
  closeMenuAndFocusTile: (tile: MenuId) => void;
  chooseSkyPreset: (preset: SkyPreset) => void;
  beginFlight: () => Promise<void>;
  watchDhaka: () => void;
  chooseLaunchSite: (site: (typeof LAUNCH_SITES)[number]) => void;
  bootBlocking: boolean;
  selectedBird: Bird;
  otherLocale: Locale;
  selectedSite: (typeof LAUNCH_SITES)[number] | null;
  selectedSky: SkyPreset;
  skyName: (id: string) => string;
  skyNote: (id: string) => string;
  weatherIconKey: HudIconName;
  pickTitleBird: (nextId: BirdId) => void;
};

export function TakeOffMenu({
  takeOffTileRef, birdTileRef, siteTileRef, skyTileRef, menuListRefs, menuFocusIntentRef, locale, t, birdId,
  titleBeat, menuOpen, setMenuOpen, touchDevice, launchSiteId, skyPresetId, focusMenuTile,
  closeMenuAndFocusTile, chooseSkyPreset, beginFlight, watchDhaka, chooseLaunchSite, bootBlocking, selectedBird,
  otherLocale, selectedSite, selectedSky, skyName, skyNote, weatherIconKey, pickTitleBird,
}: TakeOffMenuProps) {
  const menuTileOrder: ReadonlyArray<"go" | "bird" | "site" | "sky"> = ["go", "bird", "site", "sky"];

  const onMenuTileKeyDown = (tileId: "go" | "bird" | "site" | "sky", event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const index = menuTileOrder.indexOf(tileId);
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const nextTile = menuTileOrder[(index + delta + menuTileOrder.length) % menuTileOrder.length];
      if (menuOpen && menuOpen !== nextTile) setMenuOpen("");
      focusMenuTile(nextTile);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const nextTile = event.key === "Home" ? "go" : "sky";
      if (menuOpen && menuOpen !== nextTile) setMenuOpen("");
      focusMenuTile(nextTile);
      return;
    }
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && tileId !== "go") {
      event.preventDefault();
      const intent = menuOpen === tileId
        ? (event.key === "ArrowUp" ? "last" : "first")
        : "selected";
      if (menuOpen === tileId) {
        const listEl = menuListRefs.current[tileId];
        const buttons = listEl ? Array.from(listEl.querySelectorAll<HTMLButtonElement>("button")) : [];
        const target = intent === "last" ? buttons[buttons.length - 1] : buttons[0];
        target?.focus();
        target?.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else {
        menuFocusIntentRef.current = intent;
        setMenuOpen(tileId);
      }
      return;
    }
    if (event.key === "Escape" && menuOpen) {
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen("");
    }
  };

  const onMenuListKeyDown = (id: "bird" | "site" | "sky", event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenuAndFocusTile(id);
      return;
    }
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    if (buttons.length === 0) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const focusOption = (nextIndex: number) => {
      const nextButton = buttons[(nextIndex + buttons.length) % buttons.length];
      nextButton?.focus();
      nextButton?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    };
    if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      focusOption(buttons.length - 1);
      return;
    }
    if (id === "bird") {
      // The portrait grid wraps on narrow screens. Move vertically by one row.
      const columns = getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
      const stride = columns < buttons.length ? columns : 1;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        event.preventDefault();
        focusOption(currentIndex === -1 ? 0 : currentIndex + (event.key === "ArrowDown" ? stride : 1));
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        event.preventDefault();
        focusOption(currentIndex === -1 ? buttons.length - 1 : currentIndex - (event.key === "ArrowUp" ? stride : 1));
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOption(currentIndex === -1 ? 0 : currentIndex + 1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOption(currentIndex === -1 ? buttons.length - 1 : currentIndex - 1);
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const tileIndex = menuTileOrder.indexOf(id);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      const nextTile = menuTileOrder[(tileIndex + delta + menuTileOrder.length) % menuTileOrder.length];
      setMenuOpen("");
      window.requestAnimationFrame(() => focusMenuTile(nextTile));
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const needle = event.key.toLowerCase();
      for (let offset = 1; offset <= buttons.length; offset++) {
        const candidateIndex = ((currentIndex === -1 ? -1 : currentIndex) + offset) % buttons.length;
        const labelText = buttons[candidateIndex]?.textContent?.trim().toLowerCase() ?? "";
        if (labelText.startsWith(needle)) {
          event.preventDefault();
          focusOption(candidateIndex);
          break;
        }
      }
    }
  };

  const menuTile = (id: "bird" | "site" | "sky", label: string, value: ReactNode, sub: string, list: ReactNode) => (
    <div
      className={`menu-w menu-${id}${menuOpen === id ? " open" : ""}`}
      onBlur={(event) => {
        if (menuOpen === id && !event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setMenuOpen("");
        }
      }}
    >
      <button
        ref={id === "bird" ? birdTileRef : id === "site" ? siteTileRef : skyTileRef}
        type="button"
        className="menu-tile"
        title={label + " · " + sub}
        aria-haspopup="listbox"
        aria-expanded={menuOpen === id}
        aria-controls={`menu-list-${id}`}
        onKeyDown={(event) => onMenuTileKeyDown(id, event)}
        onClick={() => {
          if (menuOpen === id) {
            setMenuOpen("");
          } else {
            menuFocusIntentRef.current = "selected";
            setMenuOpen(id);
          }
        }}
      >
        <span className="visually-hidden">{label}</span>
        <span className="tile-v">{value}</span>
        <span className="visually-hidden">{sub}</span>
        <HudIcon name="chev" className="hud-chev" />
      </button>
      <div
        ref={(node) => { menuListRefs.current[id] = node; }}
        className="menu-list"
        id={`menu-list-${id}`}
        role="listbox"
        aria-orientation={id === "bird" ? "horizontal" : "vertical"}
        aria-label={label}
        aria-hidden={menuOpen !== id}
        inert={menuOpen !== id}
        onKeyDown={(event) => onMenuListKeyDown(id, event)}
      >{list}</div>
    </div>
  );

  return (
    <div className="title-menu" data-menu-open={menuOpen || undefined} aria-hidden={titleBeat === "title" || bootBlocking} inert={titleBeat === "title" || bootBlocking}>
      <div className="visually-hidden">
        <h1 className="title-name"><span>{t.titleNameA}</span> <span>{t.titleNameB}</span></h1>
        <p>{selectedSite ? fill(t.menuSummary, { bird: t[selectedBird.name], place: placeName(locale, selectedSite.label) }) : fill(t.menuSummaryAnywhere, { bird: t[selectedBird.name] })}</p>
      </div>
      <div className="menu-bar" role="toolbar" aria-label={t.menuBarLabel}>
        <button
          ref={takeOffTileRef}
          type="button"
          className="menu-tile go" onClick={beginFlight}
          onKeyDown={(event) => onMenuTileKeyDown("go", event)}
        >
          <span className="visually-hidden">{t.menuFreeFlight}</span>
          <span className="tile-v">{t.startFlight}</span>
          {!touchDevice && <kbd lang="en">{t.startKeyHint}</kbd>}
        </button>
        {menuTile(
          "bird",
          t.menuBird,
          <><BirdGlyph bird={selectedBird} className="tile-bird-glyph" />{t[selectedBird.name]}</>,
          STRINGS[otherLocale][selectedBird.name],
          BIRDS.map((bird) => (
            <BirdOption key={bird.id} bird={bird} selected={bird.id === birdId} name={t[bird.name]} note={t[bird.note]} onChoose={() => pickTitleBird(bird.id)} />
          )),
        )}
        {menuTile(
          "site",
          t.menuStart,
          <><HudIcon name="pin" />{selectedSite ? placeName(locale, selectedSite.label) : t.launchAnywhere}</>,
          selectedSite ? placeName(otherLocale, selectedSite.label) : t.launchAnywhereNote,
          LAUNCH_SITES.map((site) => (
            <MenuOption key={site.id} selected={site.id === launchSiteId} name={placeName(locale, site.label)} note={placeName(otherLocale, site.label)} onChoose={() => {
              chooseLaunchSite(site);
              closeMenuAndFocusTile("site");
            }} />
          )),
        )}
        {menuTile(
          "sky",
          t.menuSky,
          <><HudIcon name={selectedSky.id === "live" ? weatherIconKey : duskPainting(selectedSky.id, true) ? "moon" : "sun"} />{skyName(selectedSky.id)}</>,
          skyNote(selectedSky.id),
          SKY_PRESETS.map((preset) => (
            <MenuOption key={preset.id} selected={preset.id === skyPresetId} name={skyName(preset.id)} note={skyNote(preset.id)} onChoose={() => {
              chooseSkyPreset(preset);
              closeMenuAndFocusTile("sky");
            }} />
          )),
        )}
      </div>
      <button type="button" className="watch-dhaka" onClick={watchDhaka}><HudIcon name="drift" />{t.watchDhaka}</button>
    </div>
  );
}
