"use client";
import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCart } from "./CartProvider";
import { fcfa } from "@/lib/pricing";

type Props = { deliveryFee: number; freeFrom: number; allowCod: boolean; allowUssd: boolean; defaults: { name: string; phone: string; address: string; city: string } };
type Geo = "idle" | "loading" | "ok" | "denied" | "error";

export function CheckoutForm({ deliveryFee, freeFrom, allowCod, allowUssd, defaults }: Props) {
  const { lines, subtotal, clear, ready } = useCart();
  const router = useRouter();
  const [f, setF] = useState({ customerName: defaults.name, phone: defaults.phone, address: defaults.address, city: defaults.city, notes: "" });
  const [pay, setPay] = useState<"ussd" | "delivery">(allowUssd ? "ussd" : "delivery");
  const [operator, setOperator] = useState<"TMoney" | "Flooz">("TMoney");
  const [loc, setLoc] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [geo, setGeo] = useState<Geo>("idle"); const [geoMsg, setGeoMsg] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [ussdPreviewCode, setUssdPreviewCode] = useState("");
  const auto = useRef(false); // vrai tant que l'adresse a été remplie automatiquement (et pas modifiée à la main)
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (err || geoMsg || copyError) noticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [err, geoMsg, copyError]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (k === "address" || k === "city") auto.current = false;
    setF((p) => ({ ...p, [k]: e.target.value }));
  };

  const fee = freeFrom > 0 && subtotal >= freeFrom ? 0 : deliveryFee;

  useEffect(() => {
    let active = true;
    setUssdPreviewCode(""); setCopyError("");
    if (pay !== "ussd" || f.phone.replace(/\D/g, "").length < 8 || subtotal <= 0) return () => { active = false; };
    const timer = window.setTimeout(() => {
      void fetch("/api/ussd/preview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operator, phone: f.phone, items: lines.map((line) => ({ productId: line.productId, unitPrice: line.baseUnit, composedDishId: line.composedDishId, portionFormatId: line.portionFormatId, portionFormatIds: line.portionFormats?.map((format) => format.id), quantity: line.quantity, options: (line.options || []).map((option) => ({ groupId: option.groupId, itemId: option.itemId, amount: option.amount })) })) }),
      }).then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (active && response.ok && typeof data.code === "string") setUssdPreviewCode(data.code);
        else if (active) setCopyError(data.error || "Code USSD indisponible.");
      }).catch(() => { if (active) setCopyError("Code USSD momentanément indisponible."); });
    }, 450);
    return () => { active = false; window.clearTimeout(timer); };
  }, [pay, operator, f.phone, subtotal, lines]);

  async function copyUssdPreview() {
    setCopyError(""); setCopied(false);
    if (!ussdPreviewCode) { setCopyError("Le code n'est pas encore prêt. Vérifiez le numéro et réessayez."); return; }
    try { await navigator.clipboard.writeText(ussdPreviewCode); setCopied(true); }
    catch {
      try {
        const field = document.createElement("textarea"); field.value = ussdPreviewCode; field.setAttribute("readonly", ""); field.style.position = "fixed"; field.style.opacity = "0"; document.body.appendChild(field); field.select();
        const ok = document.execCommand("copy"); document.body.removeChild(field);
        if (!ok) throw new Error("copy failed");
        setCopied(true);
      } catch { setCopyError("Impossible de copier le code automatiquement sur cet appareil."); }
    }
  }

  if (!ready) return <p className="muted">Chargement…</p>;
  if (!lines.length) return <div className="panel center"><p>Votre panier est vide.</p><Link href="/menu" className="btn btn-primary">Voir le menu</Link></div>;

  function share() {
    setGeoMsg("");
    if (!("geolocation" in navigator)) { setGeo("error"); setGeoMsg("Votre téléphone ne permet pas de trouver votre position. Écrivez simplement votre adresse ci-dessous."); return; }
    setGeo("loading");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setLoc({ latitude, longitude, accuracy });
        let text = ""; let quartier = "";
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=fr&lat=${latitude}&lon=${longitude}`);
          const d = await r.json();
          const a = d.address || {};
          const road = [a.house_number, a.road].filter(Boolean).join(" ");
          quartier = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village || "";
          const ville = a.city || a.town || a.municipality || a.county || "";
          text = [road, quartier, ville].filter(Boolean).join(", ");
          if (!text && d.display_name) text = String(d.display_name).split(",").slice(0, 3).join(",").trim();
        } catch { /* adresse non trouvée : on garde seulement les coordonnées */ }
        setGeo("ok");
        if (text) {
          setF((p) => {
            const canFill = !p.address || auto.current;
            if (canFill) auto.current = true;
            return canFill ? { ...p, address: text, city: quartier || p.city } : p;
          });
          setGeoMsg("C'est fait ! Votre position est enregistrée et l'adresse a été remplie. Vérifiez-la et corrigez-la si besoin.");
        } else setGeoMsg("Votre position est enregistrée. Complétez simplement votre adresse (quartier, repère connu…).");
      },
      (e) => {
        if (e.code === 1) { setGeo("denied"); setGeoMsg("Vous avez refusé l'accès à votre position. Pas de problème : écrivez votre adresse ci-dessous. (Pour réessayer, autorisez la position dans les réglages de votre navigateur.)"); }
        else { setGeo("error"); setGeoMsg("Impossible de trouver votre position pour le moment (réseau ou GPS). Écrivez simplement votre adresse ci-dessous."); }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setErr(""); setBusy(true);
    // La fenêtre est réservée pendant le clic utilisateur ; le serveur renvoie ensuite le code calculé sur le total réel.
    const dialer = pay === "ussd" ? window.open("about:blank", "_blank") : null;
    try {
      const r = await fetch("/api/orders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, paymentMethod: pay, operator: pay === "ussd" ? operator : undefined, location: loc, items: lines.map((l) => ({ productId: l.productId, unitPrice: l.baseUnit, composedDishId: l.composedDishId, portionFormatId: l.portionFormatId, portionFormatIds: l.portionFormats?.map((f) => f.id), quantity: l.quantity, options: (l.options || []).map((o) => ({ groupId: o.groupId, itemId: o.itemId, amount: o.amount })) })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { dialer?.close(); router.replace(`/connexion?next=${encodeURIComponent("/commande")}`); setBusy(false); return; }
      if (!r.ok) { dialer?.close(); setErr(d.error || "Commande impossible."); setBusy(false); return; }
      if (pay === "ussd" && typeof d.ussdCode === "string" && d.ussdCode) {
        const telUrl = `tel:${d.ussdCode.replace(/#/g, "%23")}`;
        if (dialer) dialer.location.href = telUrl; else window.location.href = telUrl;
      } else dialer?.close();
      clear(); router.push(`/commande/${d.id}?t=${d.token}`);
    } catch {
      dialer?.close(); setErr("La commande n'a pas pu être envoyée. Vérifiez votre connexion puis réessayez."); setBusy(false);
    }
  }
  return (
    <form className="cols2" onSubmit={submit}>
      <div className="panel">
        <h3>Où devons-nous livrer ?</h3>
        {(err || geoMsg || copyError) && <div ref={noticeRef}>{err && <div className="err" role="alert">{err}</div>}</div>}
        <div className="geo">
          <div className="geo-t">📍 Livraison plus facile</div>
          <p>Appuyez sur le bouton vert : <strong>votre adresse se remplit toute seule</strong>.</p>
          <button type="button" className="btn btn-leaf geo-btn" onClick={share} disabled={geo === "loading"}>
            {geo === "loading" ? "Recherche de votre position…" : geo === "ok" ? "📍 Actualiser ma position" : "📍 Utiliser ma position pour remplir mon adresse"}
          </button>
          <small>Votre téléphone va vous demander une autorisation : choisissez « Autoriser ». Votre position sert uniquement à cette livraison. Vous pouvez aussi écrire l&apos;adresse vous-même.</small>
          {geoMsg && <div className={geo === "ok" ? "okmsg" : "err"} role="status">{geoMsg}</div>}
        </div>
        <label htmlFor="n">Nom et prénom</label><input id="n" value={f.customerName} onChange={set("customerName")} required minLength={2} maxLength={100} autoComplete="name" />
        <label htmlFor="p">Téléphone</label><input id="p" type="tel" value={f.phone} onChange={set("phone")} required autoComplete="tel" />
        <label htmlFor="a">Adresse de livraison (facultatif)</label><input id="a" value={f.address} onChange={set("address")} maxLength={500} autoComplete="street-address" />
        <label htmlFor="c">Ville ou quartier (facultatif)</label><input id="c" value={f.city} onChange={set("city")} maxLength={100} />
        <label htmlFor="i">Informations complémentaires (facultatif)</label><textarea id="i" className="checkout-notes" rows={1} value={f.notes} onChange={set("notes")} maxLength={500} placeholder="Repère, étage…" />
        <h3 style={{ marginTop: "1.4rem" }}>Mode de paiement</h3>
        <div className="payopts" role="radiogroup" aria-label="Mode de paiement">
          {allowUssd && <button type="button" role="radio" aria-checked={pay === "ussd"} className={`payopt ${pay === "ussd" ? "on" : ""}`} onClick={() => setPay("ussd")}><span className="acc-ind">{pay === "ussd" ? "✓" : ""}</span><span><strong>📱 Mobile money (USSD)</strong><small>TMoney ou Flooz : le code se compose en un clic</small></span></button>}
          {allowCod && <button type="button" role="radio" aria-checked={pay === "delivery"} className={`payopt ${pay === "delivery" ? "on" : ""}`} onClick={() => setPay("delivery")}><span className="acc-ind">{pay === "delivery" ? "✓" : ""}</span><span><strong>💵 Paiement à la livraison</strong><small>Vous payez à la réception de votre commande</small></span></button>}
        </div>
        {allowUssd && pay === "ussd" && <><label>Votre opérateur</label><div className="chips" style={{ marginTop: ".3rem" }}><button type="button" className={`chip ${operator === "TMoney" ? "on" : ""}`} onClick={() => { setOperator("TMoney"); setCopied(false); setCopyError(""); }}>TMoney</button><button type="button" className={`chip ${operator === "Flooz" ? "on" : ""}`} onClick={() => { setOperator("Flooz"); setCopied(false); setCopyError(""); }}>Flooz</button></div><p className="muted" style={{ fontSize: ".82rem", margin: ".5rem 0 .3rem" }}>Le code de paiement reste masqué. Vous pouvez le copier avant de valider la commande.</p><button type="button" className="btn btn-light btn-sm" onClick={copyUssdPreview} disabled={!ussdPreviewCode}><Copy size={16} /> {copied ? "Code USSD copié !" : "Copier le code USSD"}</button>{!ussdPreviewCode && !copyError && <small className="muted">Préparation du code…</small>}{copyError && <p className="err" role="alert">{copyError}</p>}</>}
        {!allowUssd && !allowCod && <div className="err">Aucun mode de paiement n&apos;est activé pour le moment.</div>}
      </div>
      <div className="panel">
        <h3>Votre commande</h3>
        {lines.map((l) => <div className="total" key={l.lineId}>
          <span><strong>{l.name}</strong><small style={{ display: "block", color: "var(--muted)" }}>Quantité générale : {l.quantity}</small>
            {l.variantPortionGroups?.length ? l.variantPortionGroups.map((v) => <small key={v.variantId} style={{ display: "block", color: "var(--muted)" }}><strong>{v.variantLabel}</strong>{v.formats.length ? ` : ${v.formats.map((f) => `${f.name} (${fcfa(f.price)})`).join(", ")}` : ""}</small>) : l.portionFormats?.length ? <small style={{ display: "block", color: "var(--muted)" }}>{l.portionFormats.map((f) => `${f.name} (${fcfa(f.price)})`).join(" · ")}</small> : l.portionFormatName ? <small style={{ display: "block", color: "var(--muted)" }}>Format : {l.portionFormatName}</small> : null}
            {!l.variantPortionGroups?.length && l.variantLabel ? <small style={{ display: "block", color: "var(--muted)" }}>{l.variantLabel}</small> : null}
            {(l.options || []).filter((o) => o.role !== "variant").length > 0 && <small style={{ display: "block", color: "var(--muted)" }}>Autres choix : {(l.options || []).filter((o) => o.role !== "variant").map((o) => o.label).join(", ")}</small>}
            {l.composedDishComponents?.length ? <small style={{ display: "block", color: "var(--muted)" }}>{l.composedDishComponents.join(" · ")}</small> : null}
          </span><span>{fcfa(l.quantity * l.price)}</span>
        </div>)}
        <div className="total"><span>Livraison</span><span>{fee ? fcfa(fee) : "—"}</span></div>
        <div className="total big"><span>Total</span><span>{fcfa(subtotal + fee)}</span></div>
        <button className="btn btn-primary" style={{ width: "100%", marginTop: ".8rem" }} disabled={busy || (!allowUssd && !allowCod)}>{busy ? "Préparation du paiement…" : pay === "ussd" ? "Valider ma commande" : "Confirmer la commande"}</button>
        <p className="muted" style={{ fontSize: ".8rem" }}>En commandant, vous acceptez nos <Link href="/conditions">conditions générales</Link>.</p>
      </div>
    </form>
  );
}
