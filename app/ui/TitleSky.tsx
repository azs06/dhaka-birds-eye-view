import { type CSSProperties } from "react";
import type { useTitleSky } from "./useTitleSky";

const renderSkyBirdParts = (frozenAirTransform?: string, frozenSoarYTransform?: string) => (
  <span className="sky-bird-air" style={frozenAirTransform && frozenAirTransform !== "none" ? { animation: "none", transform: frozenAirTransform } : undefined}>
    <span className="sky-bird-soar-y" style={frozenSoarYTransform && frozenSoarYTransform !== "none" ? { animation: "none", transform: frozenSoarYTransform } : undefined}>
      <span className="sky-bird-wing">
        <i className="sky-bird-part sky-bird-wing-l" />
        <i className="sky-bird-part sky-bird-wing-r" />
        <i className="sky-bird-part sky-bird-body" />
      </span>
    </span>
  </span>
);

type TitleSkyProps = Pick<
  ReturnType<typeof useTitleSky>,
  | "skyBird"
  | "skyActors"
  | "displayedArt"
  | "leavingArt"
  | "setLeavingArt"
  | "leavingStageRef"
  | "actorNodesRef"
  | "customSkyActors"
  | "setCustomSkyActors"
  | "setInitialSettled"
> & {
  prefersReducedMotion: boolean;
  hydrated: boolean;
  titleArt: "dawn" | "dusk";
  stageReady: boolean;
};

export function TitleSky({
  prefersReducedMotion, hydrated, titleArt, skyBird, setInitialSettled, customSkyActors, setCustomSkyActors,
  skyActors, displayedArt, leavingArt, setLeavingArt, stageReady, leavingStageRef, actorNodesRef,
}: TitleSkyProps) {
  return (
    <div className="title-sky" data-art={titleArt} data-bird={skyBird} data-hydrated={hydrated || undefined} data-ready={stageReady || undefined} aria-hidden="true">
      {leavingArt && !prefersReducedMotion && (
        <div
          key={`stage-out-${leavingArt.id}`}
          ref={leavingStageRef}
          className="title-sky-stage leaving-art"
          data-stage-art={leavingArt.art}
          style={{ "--stage-leave-from": String(leavingArt.startOpacity) } as CSSProperties}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setLeavingArt((cur) => (cur?.id === leavingArt.id ? null : cur));
          }}
        >
          <div className="sky-bird settled" data-bird={skyBird}>
            {renderSkyBirdParts(leavingArt.airTransform, leavingArt.soarYTransform)}
          </div>
        </div>
      )}
      <div className="title-sky-stage" data-stage-art={hydrated ? displayedArt : undefined}>
        {skyActors.map((actor) => (
          <div
            key={`actor-${actor.key}`}
            ref={(node) => {
              if (node) actorNodesRef.current.set(actor.key, node);
              else actorNodesRef.current.delete(actor.key);
            }}
            className={`sky-bird ${actor.phase}`}
            data-bird={actor.bird}
            data-entered={actor.entered || undefined}
            onAnimationEnd={(event) => {
              if (event.target !== event.currentTarget) return;
              if (actor.phase === "initial") {
                if (actor.key === 0 && !customSkyActors) setInitialSettled(true);
                setCustomSkyActors((prev) => (prev ? prev.map((item) => (item.key === actor.key && item.phase !== "leaving" ? { ...item, phase: "settled" } : item)) : prev));
              } else if (actor.phase === "entering") {
                setCustomSkyActors((prev) => (prev ? prev.map((item) => (item.key === actor.key && item.phase !== "leaving" ? { ...item, phase: "settled" } : item)) : prev));
              }
            }}
          >
            {renderSkyBirdParts()}
          </div>
        ))}
      </div>
    </div>
  );
}
