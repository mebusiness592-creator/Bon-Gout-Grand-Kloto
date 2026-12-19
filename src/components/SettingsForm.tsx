"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Settings } from "@/lib/settings";

const text: [Exclude<keyof Settings, "ai">, string][] = [
  ["name", "Nom du restaurant"], ["tagline", "Slogan"], ["phone", "Téléphone"], ["whatsapp", "Numéro WhatsApp (avec indicatif, ex. +228...)"], ["whatsappLink", "Lien WhatsApp direct (facultatif)"], ["email", "E-mail de contact"],
  ["address", "Adresse"], ["hours", "Horaires d'ouverture"],
  ["facebook", "Lien Facebook"], ["instagram", "Lien Instagram"], ["tiktok", "Lien TikTok"],
  ["youtube", "Lien de la chaîne YouTube"], ["telegram", "Lien Telegram"], ["x", "Lien X (Twitter)"], ["linkedin", "Lien LinkedIn"],
];
export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [s, setS] = useState<Settings>(initial);
  const [msg, setMsg] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(""); setErr("");
    const r = await fetch("/api/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...s, deliveryFee: Number(s.deliveryFee) || 0, freeDeliveryFrom: Number(s.freeDeliveryFrom) || 0 }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setMsg("Paramètres enregistrés."); router.refresh(); } else setErr(d.error || "Enregistrement impossible.");
  }
  return (
    <form className="panel" onSubmit={save} style={{ maxWidth: 760 }}>
      <h1 style={{ fontSize: "1.7rem" }}>Paramètres</h1>
      {msg && <div className="okmsg">{msg}</div>}{err && <div className="err">{err}</div>}
      <h3 style={{ marginTop: "1.4rem" }}>Informations et réseaux sociaux</h3><div className="row2">{text.map(([k, l]) => <div key={k}><label>{l}</label><input value={String(s[k])} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></div>)}</div>
      <h3 style={{ marginTop: "1.4rem" }}>Commande client</h3>
      <div className="check"><input id="classic-order" type="checkbox" checked={s.classicOrderEnabled} onChange={(e) => setS({ ...s, classicOrderEnabled: e.target.checked })} /><label htmlFor="classic-order">Afficher le choix « Mode classique » aux clients (désactivé par défaut)</label></div>
      <p className="muted" style={{ fontSize: ".82rem" }}>Si cette option est désactivée, le bouton « Mode classique » disparaît. Le guide étape par étape reste facultatif.</p>
      <h3 style={{ marginTop: "1.4rem" }}>Livraison</h3>
      <div className="row2"><div><label>Frais de livraison (FCFA)</label><input type="number" min={0} value={s.deliveryFee} onChange={(e) => setS({ ...s, deliveryFee: Number(e.target.value) })} /></div>
        <div><label>Livraison offerte dès (FCFA, 0 = jamais)</label><input type="number" min={0} value={s.freeDeliveryFrom} onChange={(e) => setS({ ...s, freeDeliveryFrom: Number(e.target.value) })} /></div></div>
      <label>Message sur la livraison</label><input value={s.deliveryNote} onChange={(e) => setS({ ...s, deliveryNote: e.target.value })} />
      <h3 style={{ marginTop: "1.4rem" }}>Paiement</h3>
      <div className="check"><input id="cod" type="checkbox" checked={s.allowCod} onChange={(e) => setS({ ...s, allowCod: e.target.checked })} /><label htmlFor="cod">Autoriser le paiement à la livraison</label></div>
      <div className="check"><input id="ussd" type="checkbox" checked={s.allowUssd} onChange={(e) => setS({ ...s, allowUssd: e.target.checked })} /><label htmlFor="ussd">Autoriser le paiement mobile (USSD)</label></div>
      <label>Instructions affichées au client (paiement mobile)</label><textarea rows={3} value={s.paymentInstructions} onChange={(e) => setS({ ...s, paymentInstructions: e.target.value })} />
      <p className="muted" style={{ fontSize: ".82rem" }}>Les codes USSD TMoney / Flooz se configurent dans les variables d&apos;environnement (jamais ici).</p>
      <div className="check" style={{ marginTop: ".8rem" }}><input id="nn" type="checkbox" checked={s.notifyNewOrders} onChange={(e) => setS({ ...s, notifyNewOrders: e.target.checked })} /><label htmlFor="nn">Notifications de nouvelles commandes</label></div>
      <h3 style={{ marginTop: "1.5rem" }}>Assistant IA (Gemini)</h3>
      <p className="muted" style={{ fontSize: ".82rem" }}>L'assistant reste facultatif. Si Gemini est désactivé, indisponible ou à court de quota, les fonctions habituelles du site continuent de fonctionner.</p>
      <div className="check"><input id="ai-enabled" type="checkbox" checked={s.ai.enabled} onChange={(e) => setS({ ...s, ai: { ...s.ai, enabled: e.target.checked } })} /><label htmlFor="ai-enabled"><strong>Activer l'assistant IA sur le site</strong></label></div>
      <div className="check"><input id="ai-admin" type="checkbox" checked={s.ai.adminEnabled} disabled={!s.ai.enabled} onChange={(e) => setS({ ...s, ai: { ...s.ai, adminEnabled: e.target.checked } })} /><label htmlFor="ai-admin">Autoriser l'IA dans l'administration (création de plats)</label></div>
      <div className="check"><input id="ai-client" type="checkbox" checked={s.ai.customerEnabled} disabled={!s.ai.enabled} onChange={(e) => setS({ ...s, ai: { ...s.ai, customerEnabled: e.target.checked } })} /><label htmlFor="ai-client">Autoriser l'aide IA pour les clients</label></div>
      <div className="row2" style={{ marginTop: ".65rem" }}>
        <div><label>Modèle Gemini préféré (facultatif)</label><input value={s.ai.preferredModel} placeholder="Automatique si vide" onChange={(e) => setS({ ...s, ai: { ...s.ai, preferredModel: e.target.value } })} /></div>
        <div><label>Appels admin / jour</label><input type="number" min={1} max={10000} value={s.ai.adminDailyLimit} onChange={(e) => setS({ ...s, ai: { ...s.ai, adminDailyLimit: Number(e.target.value) } })} /></div>
        <div><label>Appels par client / jour</label><input type="number" min={1} max={1000} value={s.ai.customerDailyLimit} onChange={(e) => setS({ ...s, ai: { ...s.ai, customerDailyLimit: Number(e.target.value) } })} /></div>
        <div><label>Plafond global / jour</label><input type="number" min={1} max={50000} value={s.ai.globalDailyLimit} onChange={(e) => setS({ ...s, ai: { ...s.ai, globalDailyLimit: Number(e.target.value) } })} /></div>
      </div>
      <button className="btn btn-primary" style={{ marginTop: "1.2rem" }} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button>
    </form>
  );
}
