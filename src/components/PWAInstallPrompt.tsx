"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, X, Share } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISSED_KEY = "bon-gout-pwa-install-dismissed";

/** Invitation d'installation affichée uniquement sur l'accueil. */
export function PWAInstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || ("standalone" in window.navigator && Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone));
    const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    setIos(isIOS);
    if (standalone) {
      setInstalled(true);
      return;
    }
    try {
      if (window.localStorage.getItem(DISMISSED_KEY) === "1") return;
    } catch { /* stockage indisponible : l'invitation reste utilisable */ }

    setVisible(true);
    // Le worker OneSignal existant sert également de service worker du site PWA.
    // On le réutilise pour éviter de créer un second worker sur le même périmètre.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/OneSignalSDKWorker.js", { scope: "/" })
        .catch((error) => console.warn("[PWA] Enregistrement du service worker impossible :", error));
    }
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setInstalled(true);
      setVisible(false);
      setInstallEvent(null);
      try { window.localStorage.removeItem(DISMISSED_KEY); } catch { /* ignoré */ }
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    setVisible(false);
    try { window.localStorage.setItem(DISMISSED_KEY, "1"); } catch { /* ignoré */ }
  }, []);

  const install = useCallback(async () => {
    if (!installEvent || busy) return;
    setBusy(true);
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") {
        setInstallEvent(null);
        // L'événement appinstalled confirmera l'installation et masquera définitivement l'invitation.
      } else {
        setInstallEvent(null);
        dismiss();
      }
    } catch (error) {
      console.warn("[PWA] Impossible d'ouvrir l'invitation d'installation :", error);
    } finally {
      setBusy(false);
    }
  }, [installEvent, busy, dismiss]);

  if (!visible || installed) return null;

  return (
    <section className="pwa-install container" aria-label="Installer l'application Bon Goût">
      <div className="pwa-install-icon"><Download size={23} /></div>
      <div className="pwa-install-copy">
        <strong>Retrouvez Bon Goût sur votre téléphone !</strong>
        <p>Installez notre application pour accéder plus facilement à nos plats et passer vos commandes.</p>
        {ios && !installEvent && <small>Sur iPhone : appuyez sur <Share size={13} /> Partager, puis « Sur l’écran d’accueil ».</small>}
        {!ios && !installEvent && <small>Utilisez le menu de votre navigateur puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</small>}
      </div>
      <div className="pwa-install-actions">
        {installEvent && <button type="button" className="btn btn-primary btn-sm" onClick={install} disabled={busy}>{busy ? "Ouverture…" : "Installer"}</button>}
        <button type="button" className="pwa-install-close" onClick={dismiss} aria-label="Fermer l'invitation" title="Plus tard"><X size={19} /></button>
      </div>
    </section>
  );
}
