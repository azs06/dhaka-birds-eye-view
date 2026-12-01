import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BIRDS, type BirdId, chooseBird } from "../flight/birds";
import { clamp } from "../lib/math";

type SkyBirdPhase = "initial" | "settled" | "entering" | "leaving";
type SkyBirdActor = { key: number; bird: BirdId; phase: SkyBirdPhase; entered?: boolean };

// Runs ahead of the boot sequence, which waits on the decoded stage.
export function useTitleStageDecode({
  openingBird, openingArt, portraitPhone, prefersReducedMotion, hydrated,
}: {
  openingBird: BirdId;
  openingArt: "dawn" | "dusk";
  portraitPhone: boolean;
  prefersReducedMotion: boolean;
  hydrated: boolean;
}) {
  const [decodedStage, setDecodedStage] = useState(false);
  const stageReady = decodedStage || prefersReducedMotion;

  // Decode the opening plate + sprite together so sky and bird reveal as one
  // composed shot over the matching sky gradient (failing open on error or
  // very slow networks without cutting short healthy broadband decodes).
  useEffect(() => {
    if (!hydrated || stageReady) return;
    let active = true;
    const plateUrl = openingArt === "dawn" && portraitPhone
      ? "/title/sky-dawn-phone-clean.jpg"
      : `/title/sky-${openingArt}-clean.jpg`;
    const spriteUrl = `/title/bird-sky-${openingArt}-${openingBird}.png`;
    const decodeImg = (src: string) => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => {});
    };
    const fallbackTimer = window.setTimeout(() => {
      if (active) setDecodedStage(true);
    }, 2_200);
    void Promise.all([decodeImg(plateUrl), decodeImg(spriteUrl)]).then(() => {
      window.clearTimeout(fallbackTimer);
      if (active) setDecodedStage(true);
    });
    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
    };
  }, [hydrated, stageReady, openingArt, portraitPhone, openingBird]);

  return stageReady;
}

export function useTitleSky({
  flyingRef, birdId, openingBird, openingArt, titleLeavingRef, flying, titleLeaving, portraitPhone,
  prefersReducedMotion, hydrated, titleArt,
}: {
  flyingRef: RefObject<boolean>;
  birdId: BirdId;
  openingBird: BirdId;
  openingArt: "dawn" | "dusk";
  titleLeavingRef: RefObject<boolean>;
  flying: boolean;
  titleLeaving: boolean;
  portraitPhone: boolean;
  prefersReducedMotion: boolean;
  hydrated: boolean;
  titleArt: "dawn" | "dusk";
}) {
  // Clean sky plates carry each species as its own articulated sprite layer so
  // choosing a bird glides it in along its species flyway while the previous
  // bird banks smoothly up-left from its exact live pose without teleporting.
  // `openingBird` and `openingArt` are latched on hydration so picking a new
  // bird or sky holds the currently displayed shot steady until decode finishes.
  const [pickedSkyBird, setPickedSkyBird] = useState<BirdId | null>(null);
  const skyBird: BirdId = pickedSkyBird ?? openingBird;
  const [initialSettled, setInitialSettled] = useState(false);
  const [customSkyActors, setCustomSkyActors] = useState<SkyBirdActor[] | null>(null);
  const skyActors = useMemo<SkyBirdActor[]>(
    () => customSkyActors ?? [
      { key: 0, bird: skyBird, phase: initialSettled || prefersReducedMotion ? "settled" : "initial" },
    ],
    [customSkyActors, skyBird, initialSettled, prefersReducedMotion],
  );
  const [settledArt, setSettledArt] = useState<"dawn" | "dusk" | null>(null);
  const displayedArt: "dawn" | "dusk" = settledArt ?? openingArt;
  const [leavingArt, setLeavingArt] = useState<{ art: "dawn" | "dusk"; id: number; startOpacity: number; airTransform?: string; soarYTransform?: string } | null>(null);
  const birdActorSeqRef = useRef(0);
  const artFadeSeqRef = useRef(0);
  const birdSwitchTokenRef = useRef(0);
  const artSwitchTokenRef = useRef(0);
  const leavingStageRef = useRef<HTMLDivElement>(null);
  const actorNodesRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const departurePoseRef = useRef<Map<number, { transform: string; opacity: number }>>(new Map());
  const animatedLeavingRef = useRef<Set<number>>(new Set());

  // Warm the portrait/landscape plates, both lighting sets of bird sprites, and
  // the portrait picker cards so switching birds or sky presets never flashes blank.
  useEffect(() => {
    if (flying) return;
    const primaryPlate = titleArt === "dawn" && portraitPhone
      ? "/title/sky-dawn-phone-clean.jpg"
      : `/title/sky-${titleArt}-clean.jpg`;
    new Image().src = primaryPlate;
    for (const bird of BIRDS) {
      new Image().src = `/title/bird-sky-${titleArt}-${bird.id}.png`;
      new Image().src = `/title/card-${bird.id}.jpg`;
    }
    const idlePreload = window.setTimeout(() => {
      const otherArt = titleArt === "dawn" ? "dusk" : "dawn";
      new Image().src = `/title/sky-${otherArt}-clean.jpg`;
      if (portraitPhone) new Image().src = "/title/sky-dawn-phone-clean.jpg";
      for (const bird of BIRDS) {
        new Image().src = `/title/bird-sky-${otherArt}-${bird.id}.png`;
      }
    }, 500);
    return () => window.clearTimeout(idlePreload);
  }, [flying, titleArt, portraitPhone]);

  // Smoothly dissolve the outgoing sky stage over the incoming one when the
  // player explicitly switches between a daytime preset and dusk/night.
  useEffect(() => {
    if (!hydrated) return;
    // Always invalidate any in-flight decode, even when returning to the
    // currently displayed art (e.g. Dusk -> Dawn -> Dusk before Dawn decodes).
    const token = ++artSwitchTokenRef.current;
    if (flying && !titleLeaving) {
      if (titleArt !== displayedArt || leavingArt !== null) {
        queueMicrotask(() => {
          if (token !== artSwitchTokenRef.current) return;
          setLeavingArt(null);
          setSettledArt(titleArt);
        });
      }
      return;
    }
    if (titleArt === displayedArt) return;
    const fromArt = displayedArt;
    const nextPlateUrl = titleArt === "dawn" && portraitPhone
      ? "/title/sky-dawn-phone-clean.jpg"
      : `/title/sky-${titleArt}-clean.jpg`;
    const nextSpriteUrl = `/title/bird-sky-${titleArt}-${skyBird}.png`;
    const plate = new Image();
    plate.src = nextPlateUrl;
    const sprite = new Image();
    sprite.src = nextSpriteUrl;
    void Promise.all([plate.decode(), sprite.decode()]).then(() => {
      if (token !== artSwitchTokenRef.current) return;
      if (prefersReducedMotion || (flyingRef.current && !titleLeavingRef.current)) {
        setLeavingArt(null);
        setSettledArt(titleArt);
        return;
      }
      // If reversing mid-crossfade, start the new top fade from the complement
      // of the previous leaving layer's live opacity so the mix never jumps,
      // and carry the active bird's soar transforms so it doesn't snap to phase 0.
      let startOpacity = 1;
      if (leavingStageRef.current) {
        const liveOp = Number.parseFloat(window.getComputedStyle(leavingStageRef.current).opacity);
        if (Number.isFinite(liveOp)) startOpacity = clamp(1 - liveOp, 0.05, 1);
      }
      let airTransform: string | undefined;
      let soarYTransform: string | undefined;
      const activeActor = skyActors.find((item) => item.phase !== "leaving");
      const activeNode = activeActor ? actorNodesRef.current.get(activeActor.key) : null;
      if (activeNode) {
        const airEl = activeNode.querySelector<HTMLElement>(".sky-bird-air");
        const soarYEl = activeNode.querySelector<HTMLElement>(".sky-bird-soar-y");
        if (airEl) airTransform = window.getComputedStyle(airEl).transform;
        if (soarYEl) soarYTransform = window.getComputedStyle(soarYEl).transform;
      }
      setLeavingArt({ art: fromArt, id: ++artFadeSeqRef.current, startOpacity, airTransform, soarYTransform });
      setSettledArt(titleArt);
    }).catch(() => {
      if (token !== artSwitchTokenRef.current) return;
      setLeavingArt(null);
      setSettledArt(titleArt);
    });
  }, [hydrated, flying, titleLeaving, titleArt, displayedArt, leavingArt, portraitPhone, skyBird, skyActors, prefersReducedMotion, flyingRef, titleLeavingRef]);

  const retireLeavingActor = useCallback((actorKey: number) => {
    departurePoseRef.current.delete(actorKey);
    animatedLeavingRef.current.delete(actorKey);
    setCustomSkyActors((prev) => (prev ? prev.filter((item) => item.key !== actorKey) : prev));
  }, []);

  useLayoutEffect(() => {
    for (const actor of skyActors) {
      if (actor.phase !== "leaving" || animatedLeavingRef.current.has(actor.key)) continue;
      animatedLeavingRef.current.add(actor.key);
      const el = actorNodesRef.current.get(actor.key);
      const snap = departurePoseRef.current.get(actor.key);
      const startTransform = snap?.transform ?? "translate3d(0, 0, 0) scale(1) rotate(0deg)";
      const fromOpacity = snap?.opacity ?? 1;
      if (!el || typeof el.animate !== "function") {
        window.setTimeout(() => retireLeavingActor(actor.key), prefersReducedMotion ? 260 : 1_450);
        continue;
      }
      const keyframes: Keyframe[] = prefersReducedMotion
        ? [
            { opacity: fromOpacity, transform: startTransform },
            { opacity: 0, transform: startTransform },
          ]
        : [
            { opacity: fromOpacity, transform: `${startTransform} translate3d(0%, 0%, 0) scale(1) rotate(0deg)`, offset: 0 },
            { opacity: fromOpacity * 0.88, transform: `${startTransform} translate3d(-36%, -27%, 0) scale(0.83) rotate(-4.5deg)`, offset: 0.42 },
            { opacity: 0, transform: `${startTransform} translate3d(-88%, -66%, 0) scale(0.6) rotate(-9.5deg)`, offset: 1 },
          ];
      const anim = el.animate(keyframes, {
        duration: prefersReducedMotion ? 260 : 1_420,
        easing: prefersReducedMotion ? "ease-out" : "cubic-bezier(0.24, 0.08, 0.26, 1)",
        fill: "forwards",
      });
      const fallback = window.setTimeout(() => retireLeavingActor(actor.key), prefersReducedMotion ? 320 : 1_520);
      anim.finished.catch(() => {}).finally(() => {
        window.clearTimeout(fallback);
        retireLeavingActor(actor.key);
      });
    }
  }, [skyActors, prefersReducedMotion, retireLeavingActor]);

  const pickTitleBird = (nextId: BirdId) => {
    if (nextId === birdId && skyBird === nextId) return;
    chooseBird(nextId);
    const token = ++birdSwitchTokenRef.current;
    if (skyBird === nextId) return;
    const img = new Image();
    img.src = `/title/bird-sky-${displayedArt}-${nextId}.png`;
    img.decode().catch(() => {
      if (!img.complete || img.naturalWidth === 0) throw new Error("Sprite unavailable");
    }).then(() => {
      if (token !== birdSwitchTokenRef.current) return;
      // Snapshot live pose of any active actor before React switches its class
      // to `leaving`, so interrupted entrances glide on without a 1-frame snap.
      for (const [key, node] of actorNodesRef.current.entries()) {
        if (animatedLeavingRef.current.has(key)) continue;
        const computed = window.getComputedStyle(node);
        const rawOpacity = Number.parseFloat(computed.opacity);
        departurePoseRef.current.set(key, {
          transform: computed.transform && computed.transform !== "none"
            ? computed.transform
            : "translate3d(0, 0, 0) scale(1) rotate(0deg)",
          opacity: Number.isFinite(rawOpacity) ? clamp(rawOpacity, 0, 1) : 1,
        });
      }
      setPickedSkyBird(nextId);
      setCustomSkyActors((prev) => {
        const base = prev ?? [{ key: 0, bird: skyBird, phase: initialSettled || prefersReducedMotion ? "settled" : "initial" }];
        const active = base.find((item) => item.phase !== "leaving");
        if (active?.bird === nextId) return base;
        const nextKey = ++birdActorSeqRef.current;
        const departing = base
          .map((item) => (item.phase === "leaving" ? item : { ...item, phase: "leaving" as const }))
          .slice(-3);
        return [...departing, { key: nextKey, bird: nextId, phase: prefersReducedMotion ? "settled" : "entering", entered: !prefersReducedMotion }];
      });
    }).catch(() => {});
  };

  return {
    skyBird, skyActors, displayedArt, leavingArt, setLeavingArt, leavingStageRef, actorNodesRef,
    customSkyActors, setCustomSkyActors, setInitialSettled, setPickedSkyBird, birdActorSeqRef, pickTitleBird,
  };
}

export type { SkyBirdActor, SkyBirdPhase };
