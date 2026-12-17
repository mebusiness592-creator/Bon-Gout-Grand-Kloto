"use client";
import { useState } from "react";
import { Bell } from "lucide-react";

/** Bouton « Activer les notifications » : la permission est demandée seulement quand la personne appuie. */
export function PushButton() {
  const [msg, setMsg] = useState("");
  if (!process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID) return null;
  function ask() {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (OS) => {
      try {
        if (OS.Notifications.permission === true) { setMsg("Notifications activées avec succès."); return; }
        if (OS.Notifications.permission === false) { setMsg("Vous avez refusé les notifications. Vous pourrez modifier ce choix dans les réglages du navigateur."); return; }
        await OS.Notifications.requestPermission();
        setMsg(OS.Notifications.permission ? "Notifications activées avec succès." : "Vous avez refusé les notifications. Vous pourrez modifier ce choix dans les réglages du navigateur.");
      } catch { setMsg("Impossible d'activer les notifications pour le moment. Réessayez plus tard. Sur iPhone, installez d'abord le site sur l'écran d'accueil."); }
    });
  }
  return <div style={{ margin: ".6rem 0" }}><button type="button" className="btn btn-gold btn-sm" onClick={ask}><Bell size={15} /> Activer les notifications</button>{!msg && <div className="muted" style={{ fontSize: ".82rem" }}><strong>Restez informé avec Bon Goût !</strong><p style={{ margin: ".2rem 0 0" }}>Activez les notifications pour recevoir nos actualités, nos nouveautés et les informations concernant vos commandes.</p></div>}{msg && <p className="muted" style={{ fontSize: ".85rem" }}>{msg}</p>}</div>;
}
