import { type RefObject, useCallback, useEffect, useState } from "react";
import { type CameraMode, cameraModeQueryValue } from "../flight/camera-mode";
import type { FlightActions } from "../flight/types";

export function useShareView({
  flightActionsRef, cameraMode, skyPresetId,
}: {
  flightActionsRef: RefObject<FlightActions | null>;
  cameraMode: CameraMode;
  skyPresetId: string;
}) {
  const [shareState, setShareState] = useState<"idle" | "copied" | "failed">("idle");
  const [sharedLink, setSharedLink] = useState("");

  // The spawn parameters have always worked; nothing ever produced one. This
  // turns the current spot in the sky into a link somebody else can open.
  const shareView = useCallback(async () => {
    const view = flightActionsRef.current?.readView();
    if (!view) return;
    const url = new URL(window.location.href);
    url.search = "";
    url.searchParams.set("lat", view.lat.toFixed(5));
    url.searchParams.set("lon", view.lon.toFixed(5));
    url.searchParams.set("alt", Math.round(view.alt).toString());
    url.searchParams.set("yaw", view.yaw.toFixed(3));
    if (skyPresetId !== "live") url.searchParams.set("sky", skyPresetId);
    const camParam = cameraModeQueryValue(cameraMode);
    if (camParam) url.searchParams.set("cam", camParam);
    const link = url.toString();
    try {
      await navigator.clipboard.writeText(link);
      setShareState("copied");
    } catch {
      // Clipboard access is denied in some browsers and every insecure origin.
      setShareState("failed");
      setSharedLink(link);
    }
  }, [cameraMode, flightActionsRef, skyPresetId]);

  useEffect(() => {
    if (shareState !== "copied") return;
    const timer = window.setTimeout(() => setShareState("idle"), 2_600);
    return () => window.clearTimeout(timer);
  }, [shareState]);

  return { shareState, sharedLink, shareView };
}
