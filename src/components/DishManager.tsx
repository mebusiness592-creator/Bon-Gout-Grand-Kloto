"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { ImageUploader } from "./ImageUploader";
import { DISH_CSS } from "./OrderBlocks";
import { groupsOf } from "@/lib/options";
import { priceLabel, productImage } from "@/lib/pricing";
import type { ComposedDish, OptionGroup, OptionItem, Product } from "@/lib/types";

type Mode = "variant" | "sauce" | "extra";
type Form = {
  name: string; description: string; categoryIds: string[]; priceMin: string; priceMax: string; promoPrice: string;
  main: string; gallery: string[]; videos: string[];
  variants: OptionItem[]; sauces: OptionItem[]; extras: OptionItem[]; drinks: OptionItem[]; others: OptionGroup[];
  vMulti: boolean; vReq: boolean; sMulti: boolean; sReq: boolean; eMulti: boolean; eReq: boolean; dMulti: boolean; dReq: boolean;
  requireMandatoryExtra: boolean; composedDishes: ComposedDish[]; portionFormatsEnabled: boolean; portionFormats: { id: string; name: string; price: number }[];
  mealTime: string; dailyPushReference: boolean; available: boolean; featured: boolean; homeFeatured: boolean;
};
const newId = () => Math.random().toString(36).slice(2, 10);
const blank = (mode: Mode): OptionItem => ({ id: newId(), label: "", description: "", image: "", priceMin: null, priceMax: null, ...(mode === "sauce" ? { free: true } : mode === "extra" ? { free: false } : {}) });
const num = (v: string): number | null => (v === "" ? null : Math.max(0, Math.round(Number(v)) || 0));
const isVideo = (u: string) => /\.(mp4|webm|mov)(\?.*)?$/i.test(u);

function toForm(item?: Product): Form {
  const groups = item ? groupsOf(item) : [];
  const legacy = groups.find((g) => g.id === "legacy"); // anciennes « variantes »
  const find = (r: string) => groups.find((g) => g.role === r && g.id !== "drinks")?.items || [];
  const drinksGroup = groups.find((g) => g.id === "drinks" || g.label.toLocaleLowerCase() === "boissons");
  const hasVariants = find("variant").length > 0 || Boolean(legacy?.items.length);
  const imgs = item ? (item.images?.length ? item.images : item.imageUrl ? [item.imageUrl] : []) : [];
  const form: Form = {
    name: item?.name || "", description: item?.description || "", categoryIds: item?.categoryIds?.length ? item.categoryIds : (item?.categoryId ? [item.categoryId] : []),
    priceMin: item && !hasVariants ? String(item.price ?? "") : "", priceMax: item && !hasVariants && item.priceMax ? String(item.priceMax) : "", promoPrice: item && !hasVariants && item.promoPrice ? String(item.promoPrice) : "",
    main: imgs[0] || "", gallery: imgs.slice(1), videos: item?.videos || [],
    variants: find("variant").length ? find("variant") : (legacy ? legacy.items : []),
    sauces: find("sauce").map((i) => ({ ...i, free: i.free ?? typeof i.priceMin !== "number" })),
    extras: find("extra").map((i) => ({ ...i, free: i.free === true })), drinks: (drinksGroup?.items || []).map((i) => ({ ...i, free: i.free === true })),
    others: groups.filter((g) => !g.role && g.id !== "legacy"),
    vMulti: item ? (item.allowMultipleVariants ?? true) : true, vReq: groups.find((g) => g.role === "variant")?.required ?? true,
    sMulti: groups.find((g) => g.role === "sauce")?.multiple ?? true, sReq: groups.find((g) => g.role === "sauce")?.required ?? false,
    eMulti: groups.find((g) => g.role === "extra" && g.id !== "drinks")?.multiple ?? true, eReq: groups.find((g) => g.role === "extra" && g.id !== "drinks")?.required ?? false,
    dMulti: drinksGroup?.multiple ?? true, dReq: drinksGroup?.required ?? false,
    requireMandatoryExtra: item?.requireMandatoryExtra === true, composedDishes: item?.composedDishes || [], portionFormatsEnabled: Boolean(item?.portionFormats?.length), portionFormats: item?.portionFormats || [],
    mealTime: item?.mealTime || "", dailyPushReference: Boolean(item?.dailyPushReference), available: item ? item.available === true : true, featured: Boolean(item?.featured), homeFeatured: Boolean(item?.homeFeatured),
  };
  return item?.draftData ? { ...form, ...(item.draftData as Partial<Form>) } : form;
}

function Section({ n, title, hint, count, open: o0, force = 0, children }: { n: number; title: string; hint?: string; count?: number; open?: boolean; force?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(Boolean(o0));
  useEffect(() => { if (force) setOpen(true); }, [force]);
  return (
    <section className="dsec">
      <button type="button" className="dsec-h" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dsec-n">{n}</span>
        <span className="dsec-t"><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
        {typeof count === "number" && count > 0 && <span className="dsec-c">{count}</span>}
        {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {open && <div className="dsec-b">{children}</div>}
    </section>
  );
}

/** Règles d'un groupe : plusieurs choix possibles ? choix obligatoire ? */
function GroupRules({ idp, multi, req, onMulti, onReq, requiredLocked = false, multiLabel = "Le client peut choisir plusieurs éléments", multiHint = "décoché : un seul choix" }: { idp: string; multi?: boolean; req: boolean; onMulti?: (v: boolean) => void; onReq: (v: boolean) => void; requiredLocked?: boolean; multiLabel?: string; multiHint?: string }) {
  return (
    <div style={{ display: "grid", gap: ".2rem", margin: ".7rem 0 .3rem", padding: ".6rem .8rem", border: "1px solid var(--line)", borderRadius: 12, background: "#fffdf9" }}>
      {onMulti ? <div className="check"><input id={`${idp}-m`} type="checkbox" checked={Boolean(multi)} onChange={(e) => onMulti(e.target.checked)} /><label htmlFor={`${idp}-m`}><strong>{multiLabel}</strong> <small className="muted">({multiHint})</small></label></div>
        : <small className="muted">Le client ne peut choisir qu&apos;une seule variante.</small>}
      {requiredLocked ? <small className="muted">Au moins une variante est toujours obligatoire pour commander ce plat.</small> : <div className="check"><input id={`${idp}-r`} type="checkbox" checked={req} onChange={(e) => onReq(e.target.checked)} /><label htmlFor={`${idp}-r`}><strong>Sélection obligatoire</strong> <small className="muted">(le client doit choisir avant d&apos;ajouter au panier)</small></label></div>}
    </div>
  );
}

/** Liste d'éléments (variantes / sauces / viandes-poissons-accompagnements) avec nom, description, image et prix. */
function ItemsEditor({ mode, items, onChange, addLabel, mandatoryEnabled = false }: { mode: Mode; items: OptionItem[]; onChange: (v: OptionItem[]) => void; addLabel: string; mandatoryEnabled?: boolean }) {
  const set = (i: number, patch: Partial<OptionItem>) => onChange(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));
  return (
    <div>
      {items.map((it, i) => {
        const showPrice = mode === "variant" || ((mode === "sauce" || mode === "extra") && it.free === false);
        return (
          <div className="ditem" key={it.id}>
            <div className="ditem-top">
              <input placeholder={mode === "variant" ? "Nom de la variante (ex. Fufu igname)" : mode === "sauce" ? "Nom de la sauce (ex. Arachide)" : "Nom (ex. Poulet, Poisson braisé, Alloco)"} value={it.label} maxLength={80} onChange={(e) => set(i, { label: e.target.value })} />
              <button type="button" className="btn btn-sm btn-danger" aria-label="Supprimer" onClick={() => onChange(items.filter((_, k) => k !== i))}><Trash2 size={14} /></button>
            </div>
            <textarea rows={2} placeholder="Description (facultatif)" value={it.description || ""} onChange={(e) => set(i, { description: e.target.value })} style={{ margin: ".5rem 0" }} />
            {mode === "extra" && mandatoryEnabled && (
              <div className="free" style={{ background: "#fff7ed", borderColor: "#fed7aa" }}>
                <input id={`mandatory${it.id}`} type="checkbox" checked={it.requiredForOrder === true} onChange={(e) => set(i, { requiredForOrder: e.target.checked })} />
                <label htmlFor={`mandatory${it.id}`}><strong>Accompagnement obligatoire</strong> — le client devra choisir cet élément ou un autre accompagnement marqué obligatoire</label>
              </div>
            )}
            {(mode === "sauce" || mode === "extra") && (
              <div className="free">
                <input id={`free${it.id}`} type="checkbox" checked={it.free === true} onChange={(e) => set(i, e.target.checked ? { free: true, priceMin: null, priceMax: null } : { free: false, priceMin: null, priceMax: null })} />
                <label htmlFor={`free${it.id}`}><strong>Gratuit</strong> — {mode === "extra" ? "cet accompagnement sera offert au client" : "cette sauce sera offerte au client"}</label>
              </div>)}
            {showPrice && (
              <div className="dpricebox">
                <div className="dgrid two">
                  <div><label>Prix minimum (FCFA){mode === "variant" ? " *" : ""}</label><input type="number" min={0} step={50} value={it.priceMin ?? ""} onChange={(e) => set(i, { priceMin: num(e.target.value) })} required={mode === "variant" || ((mode === "extra" || mode === "sauce") && it.free === false)} /></div>
                  <div><label>Prix maximum (FCFA)</label><input type="number" min={0} step={50} value={it.priceMax ?? ""} onChange={(e) => set(i, { priceMax: num(e.target.value) })} /></div>
                </div>
                <small className="muted">{mode === "variant" ? "Chaque variante doit avoir son propre prix. Le prix du plat principal ne sera plus utilisé." : "Le client indique le montant qu'il veut payer, entre le minimum et le maximum. Un seul prix = prix fixe."}</small>
              </div>)}
            <label>Image</label>
            <ImageUploader max={1} value={it.image ? [it.image] : []} onChange={(u) => set(i, { image: u[0] || "" })} />
            {mode === "variant" && <div style={{ marginTop: ".55rem", padding: ".65rem", border: "1px solid var(--line)", borderRadius: 10 }}>
              <div className="check"><input id={`fmt-on-${it.id}`} type="checkbox" checked={Boolean(it.portionFormatsEnabled || it.portionFormats?.length)} onChange={(e) => set(i, { portionFormatsEnabled: e.target.checked, portionFormats: e.target.checked ? (it.portionFormats || []) : [] })} /><label htmlFor={`fmt-on-${it.id}`}><strong>Activer les formats de portions pour cette variante</strong></label></div>
              {Boolean(it.portionFormatsEnabled || it.portionFormats?.length) && <div style={{ display: "grid", gap: ".4rem", marginTop: ".5rem" }}>{(it.portionFormats || []).map((fmt, fi) => <div className="dgrid two" key={fmt.id}>
                <input aria-label="Nom du format" placeholder="Nom du format" value={fmt.name} onChange={(e) => set(i, { portionFormats: it.portionFormats!.map((x, k) => k === fi ? { ...x, name: e.target.value } : x) })} />
                <div style={{ display: "flex", gap: ".35rem" }}><input aria-label="Prix du format" type="text" inputMode="numeric" pattern="[0-9]*" className="portion-price-input" value={fmt.price ?? ""} onChange={(e) => set(i, { portionFormats: it.portionFormats!.map((x, k) => k === fi ? { ...x, price: (e.target.value === "" ? null : Number(e.target.value)) as unknown as number } : x) })} /><button type="button" className="btn btn-sm btn-danger" onClick={() => set(i, { portionFormats: it.portionFormats!.filter((_, k) => k !== fi) })}>×</button></div>
              </div>)}<button type="button" className="btn btn-sm btn-light" onClick={() => set(i, { portionFormats: [...(it.portionFormats || []), { id: newId(), name: "", price: null as unknown as number }] })}>Ajouter un format</button></div>}
            </div>}
          </div>);
      })}
      <button type="button" className="btn btn-sm btn-light" style={{ marginTop: ".7rem" }} onClick={() => onChange([...items, blank(mode)])}><Plus size={14} /> {addLabel}</button>
    </div>
  );
}

export function DishManager({ items, categories }: { items: Product[]; categories: { _id: string; name: string }[] }) {
  const router = useRouter();
  const [f, setF] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [errTick, setErrTick] = useState(0); const [errSec, setErrSec] = useState<number | null>(null);
  const errRef = useRef<HTMLDivElement>(null);
  // Affiche l'erreur, ouvre la section concernée et fait défiler jusqu'au message.
  const fail = (m: string, sec: number | null = null) => { setErr(m); setErrSec(sec); setErrTick((t) => t + 1); };
  useEffect(() => {
    if (!errTick) return;
    const t = setTimeout(() => errRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    return () => clearTimeout(t);
  }, [errTick]);
  const secOf = (m: string): number | null => (/image principale/i.test(m) ? 2 : /^Variante/.test(m) ? 3 : /^Sauce/.test(m) ? 4 : /^Viande/.test(m) ? 5 : /boisson/i.test(m) ? 6 : /plat composé|composition|recette/i.test(m) ? 7 : /nom du plat|prix minimum du plat|prix maximum doit/i.test(m) ? 1 : /sauce/i.test(m) ? 4 : null);
  const catName = Object.fromEntries(categories.map((c) => [c._id, c.name]));
  const homeFeaturedCount = items.filter((it) => it.homeFeatured && it._id !== editId).length;
  const set = (patch: Partial<Form>) => setF((p) => (p ? { ...p, ...patch } : p));
  const open = (it?: Product) => { setErr(""); setEditId(it?._id || null); setF(toForm(it)); };

  function check(x: Form): string {
    if (x.name.trim().length < 2) return "Indiquez le nom du plat.";
    if (!x.main || isVideo(x.main)) return "Ajoutez une image principale du plat avant de l’enregistrer.";
    const mn = num(x.priceMin), mx = num(x.priceMax);
    if (!x.variants.length) {
      if (mn === null) return "Indiquez le prix minimum du plat.";
      if (mx !== null && mx <= mn) return "Le prix maximum doit être supérieur au prix minimum (ou laissez-le vide pour un prix fixe).";
    }
    const rng = (it: OptionItem, req: boolean, what: string) => {
      if (!it.label.trim()) return `${what} : un nom est manquant.`;
      if (req && typeof it.priceMin !== "number") return `${what} « ${it.label} » : indiquez le prix minimum et maximum.`;
      if (typeof it.priceMin === "number" && typeof it.priceMax === "number" && it.priceMax < it.priceMin) return `${what} « ${it.label} » : le maximum doit être supérieur ou égal au minimum.`;
      return "";
    };
    for (const it of x.variants) { const e = rng(it, true, "Variante"); if (e) return e; if (it.portionFormatsEnabled && (!it.portionFormats?.length || it.portionFormats.some(v => !v.name.trim() || !Number.isInteger(v.price) || v.price < 0))) return `Vérifiez les formats de la variante « ${it.label} ».`; }
    if (x.portionFormatsEnabled && (!x.portionFormats.length || x.portionFormats.some(v => !v.name.trim() || !Number.isInteger(v.price) || v.price < 0))) return "Vérifiez les noms et prix des formats de portions du plat.";
    for (const it of x.sauces) { const e = rng(it, it.free === false, "Sauce"); if (e) return e; }
    for (const it of x.extras) { const e = rng(it, it.free !== true, "Viande / poisson / accompagnement"); if (e) return e; }
    for (const it of x.drinks) { const e = rng(it, it.free !== true, "Boisson"); if (e) return e; }
    if (x.requireMandatoryExtra && !x.extras.some((it) => it.requiredForOrder)) return "Cochez au moins un accompagnement obligatoire dans la section 5.";
    for (const d of x.composedDishes) {
      if (d.name.trim().length < 2) return "Donnez un nom à chaque plat déjà composé.";
      if (!Number.isInteger(d.price) || d.price < 1) return `Indiquez le prix du plat composé « ${d.name} ».`;
      if (!d.components.length || !d.components.some((v) => v.trim())) return `Indiquez les éléments qui composent « ${d.name} ».`;
    }
    return "";
  }
  async function saveDraft() {
    if (!f || busy) return;
    setBusy(true); setErr(""); setErrSec(null);
    const r = await fetch(`/api/admin/plats${editId ? "/" + editId : ""}`, {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ draft: true, name: f.name.trim() || "Brouillon sans nom", draftData: f }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return fail(d.error || "Impossible d’enregistrer le brouillon.");
    setF(null); setEditId(null); router.refresh();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!f) return;
    const bad = check(f); if (bad) return fail(bad, secOf(bad));
    const clean = (list: OptionItem[]) => list.filter((i) => i.label.trim()).map((i) => ({ ...i, label: i.label.trim(), description: (i.description || "").trim(), image: i.image || "" }));
    const groups: OptionGroup[] = [];
    if (f.variants.length) groups.push({ id: "variants", label: "Variantes", role: "variant", required: f.vReq, multiple: f.vMulti, items: clean(f.variants) });
    if (f.sauces.length) groups.push({ id: "sauces", label: "Sauces", role: "sauce", required: f.sReq, multiple: f.sMulti, items: clean(f.sauces).map((i) => (i.free !== false ? { ...i, free: true, priceMin: null, priceMax: null } : { ...i, free: false })) });
    if (f.extras.length) groups.push({ id: "extras", label: "Viande, poisson", role: "extra", required: f.eReq, multiple: f.eMulti, items: clean(f.extras).map((i) => i.free === true ? { ...i, free: true, priceMin: null, priceMax: null } : { ...i, free: false }) });
    if (f.drinks.length) groups.push({ id: "drinks", label: "Boissons", role: "extra", required: f.dReq, multiple: f.dMulti, items: clean(f.drinks).map((i) => i.free === true ? { ...i, free: true, priceMin: null, priceMax: null } : { ...i, free: false }) });
    groups.push(...f.others.map((g) => ({ ...g, label: g.label.trim(), items: g.items.filter((x) => x.label.trim()).map((x) => ({ ...x, label: x.label.trim() })) })).filter((g) => g.label && g.items.length));
    const mn = num(f.priceMin) as number, mx = num(f.priceMax);
    const body = {
      name: f.name.trim(), description: f.description.trim(), categoryIds: f.categoryIds, categoryId: f.categoryIds[0] || null,
      priceText: f.variants.length ? "0" : (mx !== null && mx > mn ? `${mn}-${mx}` : String(mn)),
      promoPrice: f.variants.length ? null : num(f.promoPrice),
      images: [f.main, ...f.gallery].filter(Boolean), videos: f.videos, mealTime: f.mealTime || null, dailyPushReference: f.dailyPushReference,
      optionGroups: groups, portionFormats: f.portionFormatsEnabled ? f.portionFormats.filter(x => x.name.trim()) : [], available: f.available, featured: f.featured, homeFeatured: f.homeFeatured,
      allowMultipleVariants: f.vMulti, requireMandatoryExtra: f.requireMandatoryExtra, composedDishes: f.composedDishes, draft: false,
    };
    setBusy(true); setErr(""); setErrSec(null);
    const r = await fetch(`/api/admin/plats${editId ? "/" + editId : ""}`, { method: editId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { const m = d.error || "Enregistrement impossible."; return fail(m, secOf(m)); }
    setF(null); router.refresh();
  }
  async function del(it: Product) {
    if (!confirm(`Supprimer définitivement « ${it.name} » ?`)) return;
    const r = await fetch(`/api/admin/plats/${it._id}`, { method: "DELETE" });
    if (r.ok) router.refresh(); else alert((await r.json().catch(() => ({}))).error || "Suppression impossible.");
  }
  async function toggle(it: Product) {
    const r = await fetch(`/api/admin/plats/${it._id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ available: !it.available }) });
    if (r.ok) router.refresh();
    else { const d = await r.json().catch(() => ({})); alert(d.error || "Impossible de modifier la disponibilité du plat."); }
  }
  async function toggleHomeFeatured(it: Product) {
    if (!it.homeFeatured && items.filter((x) => x.homeFeatured).length >= 4) {
      alert("Vous avez déjà 4 plats en vedette sur l’accueil. Retirez d’abord une étoile.");
      return;
    }
    const r = await fetch(`/api/admin/plats/${it._id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ homeFeatured: !it.homeFeatured }) });
    if (r.ok) router.refresh();
    else { const d = await r.json().catch(() => ({})); alert(d.error || "Impossible de modifier les vedettes de l’accueil."); }
  }

  return (
    <div>
      <style dangerouslySetInnerHTML={{ __html: DISH_CSS }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: ".6rem", flexWrap: "wrap" }}>
        <h1 style={{ fontSize: "1.7rem", margin: 0 }}>Gestion du restaurant</h1>
        <button className="btn btn-primary btn-sm" onClick={() => open()}><Plus size={16} /> Ajouter un plat</button>
      </div>
      <div className="scroll" style={{ marginTop: "1rem" }}>
        <table className="tbl"><thead><tr><th>Photo</th><th>Plat</th><th>Spécialité</th><th>Prix</th><th>Dispo</th><th>Accueil</th><th /></tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="muted">Aucun plat pour le moment.</td></tr>}
            {items.map((it) => {
              const g = groupsOf(it);
              const n = (r: string) => g.find((x) => x.role === r)?.items.length || 0;
              return (
                <tr key={it._id}>
                  <td>{productImage(it) ? <img src={productImage(it)} alt="" /> : "—"}</td>
                  <td><strong>{it.name || (it.draft ? "Brouillon sans nom" : "")}</strong>{it.draft && <span className="dchip" style={{ marginLeft: ".35rem", color: "#92400e", background: "#fef3c7", borderColor: "#fcd34d", fontWeight: 800 }}>BROUILLON</span>}{it.homeFeatured && <span className="dchip" style={{ marginLeft: ".35rem", color: "#a16207" }}>⭐ Vedette accueil</span>}<div className="dchips">{n("variant") > 0 && <span className="dchip">{n("variant")} variante(s)</span>}{n("sauce") > 0 && <span className="dchip">{n("sauce")} sauce(s)</span>}{n("extra") > 0 && <span className="dchip">{n("extra")} accompagnement(s)</span>}{it.composedDishes?.length ? <span className="dchip">{it.composedDishes.length} recette(s) composée(s)</span> : null}</div></td>
                  <td>{(it.categoryIds?.length ? it.categoryIds : it.categoryId ? [it.categoryId] : []).map((id) => catName[id]).filter(Boolean).join(", ") || it.category || "—"}</td>
                  <td>{g.some((x) => x.role === "variant" && x.items.length > 0) ? "Selon variante" : priceLabel(it)}</td><td>{it.available ? "Oui" : "Non"}</td>
                  <td><button type="button" className="btn btn-sm btn-light" onClick={() => toggleHomeFeatured(it)} aria-label={it.homeFeatured ? "Retirer des vedettes de l’accueil" : "Mettre en vedette sur l’accueil"} title={it.homeFeatured ? "Retirer de l’accueil" : "Mettre en vedette sur l’accueil"} style={{ minWidth: 38, color: it.homeFeatured ? "#b7791f" : "#777" }}><Star size={17} fill={it.homeFeatured ? "currentColor" : "none"} /></button></td>
                  <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                    <button className="btn btn-sm btn-light" onClick={() => toggle(it)}>{it.available ? "Désactiver" : "Activer"}</button>{" "}
                    <button className="btn btn-sm btn-light" aria-label="Modifier" onClick={() => open(it)}><Pencil size={14} /></button>{" "}
                    <button className="btn btn-sm btn-danger" aria-label="Supprimer" onClick={() => del(it)}><Trash2 size={14} /></button>
                  </td>
                </tr>);
            })}
          </tbody></table>
      </div>

      {f && (
        <div className="modal" onClick={(e) => { if (e.target === e.currentTarget) setF(null); }}>
          <form className="box dish-sheet" onSubmit={save}>
            <div className="dish-head"><h2>{editId ? "Modifier le plat" : "Nouveau plat"}</h2><button type="button" className="xbtn" aria-label="Fermer" onClick={() => setF(null)}><X size={22} /></button></div>
            <div className="dish-body">
              {err && <div ref={errRef} tabIndex={-1} className="err" role="alert" style={{ margin: 0, fontWeight: 700 }}>⚠️ {err}</div>}

              <Section n={1} force={errSec === 1 ? errTick : 0} title="Informations et prix" hint="Nom, description, spécialité, prix" open>
                <label htmlFor="d-name">Nom du plat *</label><input id="d-name" value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} placeholder="Ex. : nom du plat" required />
                <label htmlFor="d-desc">Description</label><textarea id="d-desc" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} />
                <label>Spécialités (vous pouvez en choisir plusieurs)</label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: ".45rem", padding: ".7rem", border: "1px solid var(--line)", borderRadius: 12, background: "#fffdf9" }}>
                  {categories.map((c) => <label key={c._id} className="check" style={{ margin: 0 }}><input type="checkbox" checked={f.categoryIds.includes(c._id)} onChange={(e) => set({ categoryIds: e.target.checked ? [...f.categoryIds, c._id] : f.categoryIds.filter((id) => id !== c._id) })} /><span>{c.name}</span></label>)}
                  {!categories.length && <small className="muted">Aucune spécialité créée pour le moment.</small>}
                </div>
                <div className="check" style={{ marginTop: ".45rem" }}><input id="d-home-ft" type="checkbox" checked={f.homeFeatured} disabled={!f.homeFeatured && homeFeaturedCount >= 4} onChange={(e) => set({ homeFeatured: e.target.checked })} /><label htmlFor="d-home-ft"><strong>⭐ Mettre ce plat en vedette sur l’accueil</strong>{!f.homeFeatured && homeFeaturedCount >= 4 ? <small className="muted">Maximum de 4 plats déjà sélectionnés. Désélectionnez-en un autre.</small> : <small className="muted">Maximum 4 plats. Si moins de 4 sont choisis, les places restantes seront complétées automatiquement.</small>}</label></div>
                {f.variants.length === 0 ? <>
                  <div className="dgrid three">
                    <div><label htmlFor="d-min">Prix minimum (FCFA) *</label><input id="d-min" type="number" min={0} step={50} value={f.priceMin} onChange={(e) => set({ priceMin: e.target.value })} required /></div>
                    <div><label htmlFor="d-max">Prix maximum (FCFA)</label><input id="d-max" type="number" min={0} step={50} value={f.priceMax} onChange={(e) => set({ priceMax: e.target.value })} /></div>
                    <div><label htmlFor="d-promo">Prix promotionnel</label><input id="d-promo" type="number" min={0} step={50} value={f.promoPrice} onChange={(e) => set({ promoPrice: e.target.value })} /></div>
                  </div>
                  <small className="muted">Maximum vide = prix fixe. Avec un maximum, le client indique son montant entre les deux (la promotion ne s&apos;applique qu&apos;aux prix fixes).</small>
                </> : <p className="muted" style={{ margin: ".5rem 0" }}>Ce plat possède des variantes : le prix du plat principal est désactivé. Chaque variante doit avoir son propre prix.</p>}
              </Section>

              <Section n={2} force={errSec === 2 ? errTick : 0} title="Photos et vidéo" hint="Image principale, galerie, vidéo facultative" count={(f.main ? 1 : 0) + f.gallery.length + f.videos.length} open>
                <label>Image principale *</label>
                <ImageUploader max={1} value={f.main && !isVideo(f.main) ? [f.main] : []} onChange={(v) => set({ main: v[0] || "" })} />
                <label>Galerie de photos</label>
                <ImageUploader max={7} value={f.gallery} onChange={(v) => set({ gallery: v })} />
                <label>Vidéo (facultatif)</label>
                <ImageUploader videoOnly max={4} value={f.videos} onChange={(v) => set({ videos: v })} />
                <small className="muted">L’image principale est obligatoire pour enregistrer le plat. La galerie et la vidéo restent facultatives. L&apos;image principale, la galerie et la vidéo défilent automatiquement sur la fiche du plat. Vidéo : MP4, WebM ou MOV, 80 Mo maximum.</small>
              </Section>

              <Section n={3} force={errSec === 3 ? errTick : 0} title="Formats, portions et variantes" hint={f.name.trim() ? `Formats ou variantes possibles de ${f.name.trim()}` : "Ajoutez les formats, portions ou variantes de ce plat"} count={f.variants.length} open={f.variants.length > 0}>
                <p className="muted" style={{ margin: ".6rem 0 0" }}>Ajoutez ici les formats proposés pour ce plat (ex. demi-portion, portion normale, grande portion). Indiquez un prix fixe dans « Prix minimum » et laissez « Prix maximum » vide : le client choisira simplement un format et son tarif. Par défaut, le client peut sélectionner plusieurs variantes différentes dans une même commande. Décochez cette option uniquement si vous voulez limiter la commande à une seule variante.</p>
                <GroupRules idp="gv" multi={f.vMulti} req={f.vReq} onMulti={(v) => set({ vMulti: v })} onReq={(v) => set({ vReq: v })} multiLabel="Le client peut choisir plusieurs variantes" multiHint="plusieurs variantes différentes dans une même commande" />
                <ItemsEditor mode="variant" items={f.variants} onChange={(v) => set({ variants: v, ...(v.length ? { priceMin: "", priceMax: "", promoPrice: "" } : {}) })} addLabel="Ajouter une variante" />
              </Section>

              {f.variants.length === 0 && <div style={{ padding: ".75rem", border: "1px solid var(--line)", borderRadius: 12, marginTop: ".7rem" }}>
                <div className="check"><input id="d-portions" type="checkbox" checked={f.portionFormatsEnabled} onChange={(e) => set({ portionFormatsEnabled: e.target.checked, portionFormats: e.target.checked && !f.portionFormats.length ? [{ id: newId(), name: "Petite portion", price: num(f.priceMin) || 0 }] : f.portionFormats })} /><label htmlFor="d-portions"><strong>Activer les formats de portions</strong></label></div>
                {f.portionFormatsEnabled && <div style={{ display: "grid", gap: ".4rem", marginTop: ".55rem" }}>{f.portionFormats.map((fmt, i) => <div className="dgrid two" key={fmt.id}>
                  <input placeholder="Nom du format" value={fmt.name} onChange={(e) => set({ portionFormats: f.portionFormats.map((x, k) => k === i ? { ...x, name: e.target.value } : x) })} />
                  <div style={{ display: "flex", gap: ".35rem" }}><input type="text" inputMode="numeric" pattern="[0-9]*" className="portion-price-input" aria-label="Prix du format" value={fmt.price ?? ""} onChange={(e) => set({ portionFormats: f.portionFormats.map((x, k) => k === i ? { ...x, price: (e.target.value === "" ? null : Number(e.target.value)) as unknown as number } : x) })} /><button type="button" className="btn btn-sm btn-danger" onClick={() => set({ portionFormats: f.portionFormats.filter((_, k) => k !== i) })}>×</button></div>
                </div>)}<button type="button" className="btn btn-sm btn-light" onClick={() => set({ portionFormats: [...f.portionFormats, { id: newId(), name: "", price: null as unknown as number }] })}>Ajouter un format</button></div>}
              </div>}
              <Section n={4} force={errSec === 4 ? errTick : 0} title="Sauces" hint="Autant de sauces que vous voulez — le client peut en choisir plusieurs" count={f.sauces.length} open={f.sauces.length > 0}>
                <GroupRules idp="gs" multi={f.sMulti} req={f.sReq} onMulti={(v) => set({ sMulti: v })} onReq={(v) => set({ sReq: v })} />
                <ItemsEditor mode="sauce" items={f.sauces} onChange={(v) => set({ sauces: v })} addLabel="Ajouter une sauce" />
              </Section>

              <Section n={5} force={errSec === 5 ? errTick : 0} title="Accompagnements (viandes et poissons)" hint="Ajoutez les viandes et poissons proposés au client" count={f.extras.length} open={f.extras.length > 0}>
                <GroupRules idp="ge" multi={f.eMulti} req={f.eReq} onMulti={(v) => set({ eMulti: v })} onReq={(v) => set({ eReq: v })} />
                <ItemsEditor mode="extra" items={f.extras} onChange={(v) => set({ extras: v })} addLabel="Ajouter un élément" mandatoryEnabled={f.requireMandatoryExtra} />
              </Section>

              <Section n={6} force={errSec === 6 ? errTick : 0} title="Accompagnements (boissons)" hint="Ajoutez les boissons proposées avec ce plat" count={f.drinks.length} open={f.drinks.length > 0}>
                <GroupRules idp="gd" multi={f.dMulti} req={f.dReq} onMulti={(v) => set({ dMulti: v })} onReq={(v) => set({ dReq: v })} />
                <ItemsEditor mode="extra" items={f.drinks} onChange={(v) => set({ drinks: v })} addLabel="Ajouter une boisson" />
              </Section>

              <Section n={7} force={errSec === 7 ? errTick : 0} title="Plats déjà composés et options avancées" hint="Préparez des recettes complètes que le client pourra commander directement" count={f.composedDishes.length || undefined} open={f.composedDishes.length > 0}>
                <div style={{ padding: ".8rem", border: "1px solid var(--line)", borderRadius: 14, background: "#fffdf9", marginTop: ".7rem" }}>
                  <h4 style={{ margin: "0 0 .3rem" }}>Plats déjà composés par le restaurant</h4>
                  <p className="muted" style={{ margin: "0 0 .6rem" }}>Créez des recettes complètes à partir de « {f.name.trim() || "ce plat"} », avec leurs éléments et leur prix final. Le client pourra choisir directement une recette préparée à l'avance par le restaurant.</p>
                  {f.composedDishes.map((d, i) => (
                    <div className="ditem" key={d.id}>
                      <div className="ditem-top"><input placeholder={f.name.trim() ? `Nom de la recette à base de ${f.name.trim()}` : "Nom de la recette composée"} value={d.name} maxLength={100} onChange={(e) => set({ composedDishes: f.composedDishes.map((x, k) => k === i ? { ...x, name: e.target.value } : x) })} /><button type="button" className="btn btn-sm btn-danger" aria-label="Supprimer cette composition" onClick={() => set({ composedDishes: f.composedDishes.filter((_, k) => k !== i) })}><Trash2 size={14} /></button></div>
                      <label>Description (facultatif)</label><textarea rows={2} value={d.description || ""} onChange={(e) => set({ composedDishes: f.composedDishes.map((x, k) => k === i ? { ...x, description: e.target.value } : x) })} />
                      <label>Éléments qui composent ce plat (un élément par ligne)</label><textarea rows={3} placeholder={`${(d.name || f.name || "Ce plat").trim()}\nSauce au choix\nAccompagnement au choix` } value={d.components.join("\n")} onChange={(e) => set({ composedDishes: f.composedDishes.map((x, k) => k === i ? { ...x, components: e.target.value.split("\n").map((v) => v.trim()).filter(Boolean) } : x) })} />
                      <div className="dgrid two"><div><label>Prix complet (FCFA) *</label><input type="number" min={0} step={50} value={d.price} onChange={(e) => set({ composedDishes: f.composedDishes.map((x, k) => k === i ? { ...x, price: num(e.target.value) ?? 0 } : x) })} /></div><div><label>Photo du plat (facultatif)</label><ImageUploader max={1} value={d.image ? [d.image] : []} onChange={(u) => set({ composedDishes: f.composedDishes.map((x, k) => k === i ? { ...x, image: u[0] || "" } : x) })} /></div></div>
                    </div>
                  ))}
                  <button type="button" className="btn btn-sm btn-light" style={{ marginTop: ".7rem" }} onClick={() => set({ composedDishes: [...f.composedDishes, { id: newId(), name: "", description: "", image: "", price: 0, components: [] }] })}><Plus size={14} /> Ajouter un plat déjà composé</button>
                </div>
                <div style={{ marginTop: ".8rem", padding: ".75rem", border: "1px solid var(--line)", borderRadius: 12, background: "#fffdf9" }}>
                  <div className="check"><input id="d-required-extra" type="checkbox" checked={f.requireMandatoryExtra} onChange={(e) => set({ requireMandatoryExtra: e.target.checked })} /><label htmlFor="d-required-extra"><strong>Exiger au moins un accompagnement payant</strong></label></div>
                  <small className="muted">Décoché par défaut. Activez cette option, puis cochez « Accompagnement obligatoire » sur les viandes ou poissons concernés dans la section 5.</small>
                  {f.requireMandatoryExtra && f.extras.length === 0 && <p className="muted" style={{ marginBottom: 0 }}>Ajoutez d’abord les accompagnements dans la section 5.</p>}
                </div>
                <div className="check" style={{ marginTop: ".8rem" }}><input id="d-av" type="checkbox" checked={!f.available} onChange={(e) => set({ available: !e.target.checked })} /><label htmlFor="d-av">Indisponible sur le site</label></div>
                <div className="check"><input id="d-ft" type="checkbox" checked={f.featured} onChange={(e) => set({ featured: e.target.checked })} /><label htmlFor="d-ft">Mettre en avant (plat populaire)</label></div>

                <label htmlFor="d-meal">Moment de la journée (notifications automatiques)</label>
                <select id="d-meal" value={f.mealTime} onChange={(e) => set({ mealTime: e.target.value })}><option value="">— Non utilisé —</option><option value="matin">Petit-déjeuner (matin)</option><option value="midi">Déjeuner (midi)</option><option value="soir">Dîner (soir)</option></select>
                <div className="check" style={{ marginTop: ".55rem" }}><input id="d-push-reference" type="checkbox" checked={f.dailyPushReference} onChange={(e) => set({ dailyPushReference: e.target.checked })} /><label htmlFor="d-push-reference"><strong>Utiliser ce plat comme image de référence des notifications push quotidiennes</strong></label></div>
                <small className="muted">Cochez cette case pour autoriser la photo de ce plat à illustrer les messages quotidiens. Associez aussi le plat au bon moment (matin, midi ou soir).</small>
              </Section>
            </div>
            <div className="dfoot">
              {err && <span style={{ marginRight: "auto", color: "#991b1b", fontSize: ".82rem", fontWeight: 700, maxWidth: "60%", lineHeight: 1.25 }}>⚠️ {err}</span>}
              <button type="button" className="btn btn-light" onClick={() => setF(null)}>Annuler</button>
              <button type="button" className="btn btn-light" disabled={busy} onClick={saveDraft}>{busy ? "Enregistrement…" : "Enregistrer en brouillon"}</button>
              <button className="btn btn-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer le plat"}</button>
            </div>
          </form>
        </div>)}
    </div>
  );
}