import type { Bird } from "../flight/birds";
import { HudIcon } from "./HudIcon";

/** One choice in a take-off menu list: name, a line about it, and a tick when chosen. */
export function MenuOption({ selected, name, note, swatch, onChoose }: { selected: boolean; name: string; note: string; swatch?: string; onChoose: () => void }) {
  return (
    <button type="button" role="option" className={`menu-opt${selected ? " selected" : ""}${swatch ? "" : " no-swatch"}`} aria-selected={selected} onClick={onChoose}>
      <i aria-hidden="true" style={swatch ? { background: swatch } : undefined} />
      <b>{name}</b>
      <small>{note}</small>
      {selected && <HudIcon name="check" className="opt-check" />}
    </button>
  );
}

/** One bird card in the horizontal picker: painted portrait, name and field note. */
export function BirdOption({ bird, selected, name, note, onChoose }: { bird: Bird; selected: boolean; name: string; note: string; onChoose: () => void }) {
  return (
    <button type="button" role="option" className={`bird-card${selected ? " selected" : ""}`} aria-selected={selected} onClick={onChoose}>
      <span className="bird-card-media" aria-hidden="true">
        <i className="bird-card-art" style={{ backgroundImage: `url("/title/card-${bird.id}.jpg")` }} />
        {selected && <span className="bird-card-check"><HudIcon name="check" className="opt-check" /></span>}
      </span>
      <span className="bird-card-body">
        <b>{name}</b>
        <small>{note}</small>
      </span>
    </button>
  );
}
