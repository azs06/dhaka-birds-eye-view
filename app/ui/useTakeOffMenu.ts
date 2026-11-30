import { type Dispatch, type RefObject, type SetStateAction, useCallback, useEffect, useRef } from "react";
import { focusedControlClaim } from "./focus-claims";
import type { MenuId, MenuOpen, MenuTileId } from "./panel-types";

// The take-off menu's tile refs and the two focus helpers.
// No effects live here, so it can be called before anything that needs them.
export function useTakeOffMenuFocus(setMenuOpen: Dispatch<SetStateAction<MenuOpen>>) {
  const takeOffTileRef = useRef<HTMLButtonElement>(null);
  const birdTileRef = useRef<HTMLButtonElement>(null);
  const siteTileRef = useRef<HTMLButtonElement>(null);
  const skyTileRef = useRef<HTMLButtonElement>(null);
  const menuListRefs = useRef<Record<"bird" | "site" | "sky", HTMLDivElement | null>>({ bird: null, site: null, sky: null });
  const menuFocusIntentRef = useRef<"selected" | "first" | "last" | null>(null);

  const focusMenuTile = useCallback((tile: "go" | "bird" | "site" | "sky") => {
    const node = tile === "go"
      ? takeOffTileRef.current
      : tile === "bird"
        ? birdTileRef.current
        : tile === "site"
          ? siteTileRef.current
          : skyTileRef.current;
    node?.focus();
  }, []);

  const closeMenuAndFocusTile = useCallback((tile: "bird" | "site" | "sky") => {
    setMenuOpen("");
    window.requestAnimationFrame(() => focusMenuTile(tile));
  }, [focusMenuTile, setMenuOpen]);

  return {
    takeOffTileRef, birdTileRef, siteTileRef, skyTileRef, menuListRefs, menuFocusIntentRef,
    focusMenuTile, closeMenuAndFocusTile,
  };
}

// Title-screen keys and the focus moves that follow the menu opening.
export function useTakeOffMenuKeys({
  takeOffTileRef, menuListRefs, menuFocusIntentRef, flying, titleBeat, setTitleBeat, menuOpen,
  focusMenuTile, beginFlight, bootBlocking,
}: {
  takeOffTileRef: RefObject<HTMLButtonElement | null>;
  menuListRefs: RefObject<Record<MenuId, HTMLDivElement | null>>;
  menuFocusIntentRef: RefObject<"selected" | "first" | "last" | null>;
  flying: boolean;
  titleBeat: "menu" | "title";
  setTitleBeat: Dispatch<SetStateAction<"menu" | "title">>;
  menuOpen: MenuOpen;
  focusMenuTile: (tile: MenuTileId) => void;
  beginFlight: () => Promise<void>;
  bootBlocking: boolean;
}) {
  const beatMenuFocusedRef = useRef(false);

  // Press-start, the way a flight-sim title screen answers. On the title any key
  // brings up the menu; on the menu Enter or Space takes off without reaching
  // for the mouse, and arrow keys jump straight into the tile bar. The focus
  // guard leaves keys to a focused control, so Enter on a tile opens that tile
  // instead of taking off.
  useEffect(() => {
    if (flying || bootBlocking) return;
    const onTitleKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
      if (focusedControlClaim(event.target) !== "none") return;
      if (titleBeat === "title") {
        if (event.code === "Space" || event.code === "Enter") event.preventDefault();
        setTitleBeat("menu");
        return;
      }
      if (!menuOpen && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.code)) {
        event.preventDefault();
        focusMenuTile(event.code === "End" || event.code === "ArrowLeft" ? "sky" : "go");
        return;
      }
      if (event.code !== "Enter" && event.code !== "Space") return;
      if (menuOpen) return;
      event.preventDefault();
      void beginFlight();
    };
    window.addEventListener("keydown", onTitleKey);
    return () => window.removeEventListener("keydown", onTitleKey);
  }, [flying, bootBlocking, beginFlight, focusMenuTile, menuOpen, setTitleBeat, titleBeat]);

  // Move keyboard focus onto the Take off tile whenever Beat 2 opens (or returns
  // from flight) so the bottom menu bar is immediately keyboard-navigable.
  useEffect(() => {
    if (flying || titleBeat !== "menu" || bootBlocking) {
      beatMenuFocusedRef.current = false;
      return;
    }
    if (beatMenuFocusedRef.current) return;
    beatMenuFocusedRef.current = true;
    const frame = window.requestAnimationFrame(() => {
      takeOffTileRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [flying, titleBeat, bootBlocking, takeOffTileRef]);

  // Opening any setup dropdown hands focus into its listbox (selected option
  // first, or first/last when opened with ArrowDown/ArrowUp).
  useEffect(() => {
    if (!menuOpen) return;
    const targetId = menuOpen;
    const intent = menuFocusIntentRef.current ?? "selected";
    menuFocusIntentRef.current = null;
    const frame = window.requestAnimationFrame(() => {
      const listEl = menuListRefs.current[targetId];
      if (!listEl) return;
      const buttons = Array.from(listEl.querySelectorAll<HTMLButtonElement>("button"));
      if (buttons.length === 0) return;
      const target = intent === "first"
        ? buttons[0]
        : intent === "last"
          ? buttons[buttons.length - 1]
          : buttons.find((button) => button.classList.contains("selected")) ?? buttons[0];
      target?.focus();
      target?.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [menuFocusIntentRef, menuListRefs, menuOpen]);
}
