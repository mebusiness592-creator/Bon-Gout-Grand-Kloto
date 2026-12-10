"use client";
import { useEffect } from "react";

declare global {
  interface Window {
    OneSignalDeferred?: Array<(os: any) => void | Promise<void>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    __bgOneSignalInitialized?: boolean;
  }
}
const APP_ID = process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID;

/** Initialise OneSignal une seule fois et rattache l'appareil à la session active, côté client comme administration. */
export function OneSignalInit({ userId }: { userId?: string }) {
  useEffect(() => {
    if (!APP_ID) return;
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OS) => {
      try {
        if (!window.__bgOneSignalInitialized) {
          await OS.init({
            appId: APP_ID,
            serviceWorkerPath: "OneSignalSDKWorker.js",
            allowLocalhostAsSecureOrigin: true,
            notifyButton: { enable: false },
          });
          window.__bgOneSignalInitialized = true;
        }
        // Chaque appareil suit le compte connecté : un appareil partagé ne doit pas
        // continuer à recevoir les notifications du compte précédent.
        if (userId) await OS.login(userId);
        else await OS.logout();
      } catch (error) {
        console.warn("[OneSignal] Initialisation ou synchronisation du compte impossible :", error);
      }
    });
    if (!document.getElementById("onesignal-sdk")) {
      const script = document.createElement("script");
      script.id = "onesignal-sdk";
      script.defer = true;
      script.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";
      document.head.appendChild(script);
    }
  }, [userId]);
  return null;
}
