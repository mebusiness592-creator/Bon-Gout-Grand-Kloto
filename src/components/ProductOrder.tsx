"use client";
import { useState } from "react";
import { Check, ShoppingBasket } from "lucide-react";
import { useCart, type CartOption } from "./CartProvider";
import { Slides } from "./Slides";
import type { OptionGroup, OptionItem, Product } from "@/lib/types";
import { groupsOf, itemKind } from "@/lib/options";
import { effectivePrice, fcfa, isPromo, isRange, priceLabel } from "@/lib/pricing";

type Sel = Record<string, Record<string, string>>; // groupe -> accompagnement -> montant saisi (texte)

export function ProductOrder({ p }: { p: Product }) {
  const { add, addMany } = useCart();
  const rank = (g: OptionGroup) => (g.role === "variant" ? 0 : g.role === "sauce" ? 1 : g.role === "extra" ? 2 : 3);
  const groups = [...groupsOf(p)].map((g) => g.role === "variant" ? { ...g, multiple: p.allowMultipleVariants !== false } : g).sort((a, b) => rank(a) - rank(b));
  const vg = groups.find((g) => g.role === "variant");
  const hasVariants = Boolean(vg && vg.items.length > 0);
  const range = !hasVariants && isRange(p) && !p.portionFormats?.length;
  const media = [...(p.images?.length ? p.images : p.imageUrl ? [p.imageUrl] : []), ...(p.videos || [])];
  const [sel, setSel] = useState<Sel>({});
  const [orderMode, setOrderMode] = useState<"ready" | "custom">(p.composedDishes?.length ? "ready" : "custom");
  const [presetId, setPresetId] = useState(p.composedDishes?.[0]?.id || "");
  const selectedPreset = p.composedDishes?.find((d) => d.id === presetId);
  const [amount, setAmount] = useState(String(p.price));
  const [qty, setQty] = useState(1);
  const [portionCounts, setPortionCounts] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState(""); const [done, setDone] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [expandedVariants, setExpandedVariants] = useState<Record<string, boolean>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const out = !p.available || (typeof p.stock === "number" && p.stock <= 0);

  const amountOf = (it: OptionItem, text: string) => { const k = itemKind(it); return k === "none" ? 0 : k === "fixed" ? (it.priceMin as number) : Number(text); };
  // Avec plusieurs variantes, le prix de chaque variante sélectionnée s'additionne.
  const selectedVariants = vg ? vg.items.filter((it) => sel[vg.id]?.[it.id] !== undefined) : [];
  const vPriced = selectedVariants.length > 0 && selectedVariants.every((it) => itemKind(it) !== "none");
  const dishUnit = hasVariants
    ? (vPriced && vg ? selectedVariants.reduce((total, it) => total + amountOf(it, sel[vg.id][it.id]), 0) : 0)
    : range ? Number(amount) : effectivePrice(p);
  const extras = groups.reduce((s, g) => (g.role === "variant" ? s : s + g.items.reduce((t, it) => { const t0 = sel[g.id]?.[it.id]; return t0 === undefined ? t : t + (amountOf(it, t0) || 0); }, 0)), 0);
  const activeVariant = selectedVariants.length === 1 ? selectedVariants[0] : undefined;
  const availablePortionFormats = activeVariant?.portionFormats?.length ? activeVariant.portionFormats : (!hasVariants ? p.portionFormats || [] : []);
  const selectedPortionFormats = availablePortionFormats.filter((f) => (portionCounts[f.id] || 0) > 0);
  const portionBase = availablePortionFormats.length ? selectedPortionFormats.reduce((sum, f) => sum + f.price * portionCounts[f.id], 0) : dishUnit;
  const unit = orderMode === "ready" && selectedPreset ? selectedPreset.price : (Number.isFinite(portionBase) ? portionBase : 0) + (availablePortionFormats.length ? extras * selectedPortionFormats.length : extras);

  function toggle(g: OptionGroup, it: OptionItem) {
    setSel((prev) => {
      const cur = { ...(prev[g.id] || {}) };
      if (cur[it.id] !== undefined) { if (!g.multiple && g.required) return prev; delete cur[it.id]; }
      else { if (!g.multiple) for (const k of Object.keys(cur)) delete cur[k]; cur[it.id] = typeof it.priceMin === "number" ? String(it.priceMin) : ""; }
      return { ...prev, [g.id]: cur };
    });
  }
  function setAmt(g: OptionGroup, it: OptionItem, v: string) { setSel((prev) => ({ ...prev, [g.id]: { ...(prev[g.id] || {}), [it.id]: v } })); }

  // Affiche l'erreur ET fait défiler la page jusqu'au groupe concerné (surligné quelques secondes).
  function fail(m: string, id?: string) {
    setMsg(m); setFlash(id || null);
    setTimeout(() => document.getElementById(id ? `grp-${id}` : "pd-msg")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFlash(null), 2600);
  }

  function click() {
    setMsg("");
    if (orderMode === "ready") {
      if (!selectedPreset) return fail("Choisissez un plat déjà composé.", "presets");
      if (add({ productId: p._id, name: p.name, price: selectedPreset.price, image: selectedPreset.image || media.find((u) => !/\.(mp4|webm|mov)(\?.*)?$/i.test(u)), section: p.section, options: [], variantLabel: selectedPreset.name, composedDishId: selectedPreset.id, composedDishName: selectedPreset.name, composedDishDescription: selectedPreset.description || "", composedDishComponents: selectedPreset.components }, qty)) { setDone(true); setTimeout(() => setDone(false), 1800); } return;
    }
    if (hasVariants && (!selectedVariants.length || !vPriced)) return fail("Veuillez choisir au moins une variante dont le prix est correctement configuré.", vg?.id);
    if (selectedVariants.length > 1 && selectedVariants.some((it) => it.portionFormats?.length)) return fail("Pour utiliser les formats de portions, choisissez une seule variante.", vg?.id);
    if (availablePortionFormats.length && (!selectedPortionFormats.length || selectedPortionFormats.some((f) => !Number.isInteger(portionCounts[f.id]) || portionCounts[f.id] < 1 || portionCounts[f.id] > 30))) return fail("Choisissez au moins un format et vérifiez le nombre de portions de chaque format.");
    if (range && (!Number.isInteger(dishUnit) || dishUnit < p.price || dishUnit > (p.priceMax as number))) return fail(`Entrez un montant entre ${fcfa(p.price)} et ${fcfa(p.priceMax as number)}.`, "dish");
    const options: CartOption[] = [];
    for (const g of groups) {
      const chosen = g.items.filter((it) => sel[g.id]?.[it.id] !== undefined);
      if (g.required && !chosen.length) return fail(`Veuillez choisir : ${g.label}.`, g.id);
      for (const it of chosen) {
        const k = itemKind(it); const a = amountOf(it, sel[g.id][it.id]);
        if (k === "range" && !(g.role === "variant" && it.portionFormats?.length) && (!Number.isInteger(a) || a < (it.priceMin as number) || a > (it.priceMax as number))) return fail(`« ${it.label} » : entrez un montant entre ${fcfa(it.priceMin as number)} et ${fcfa(it.priceMax as number)}.`, g.id);
        options.push({ groupId: g.id, groupLabel: g.label, itemId: it.id, label: it.label, ...(it.free === true ? { free: true } : {}), ...(k === "none" ? {} : { amount: a }) });
      }
    }
    if (p.requireMandatoryExtra) {
      const mandatoryItems = groups.filter((g) => g.role === "extra").flatMap((g) => g.items.filter((it) => it.requiredForOrder));
      const mandatorySelected = groups.some((g) => g.role === "extra" && g.items.some((it) => it.requiredForOrder && sel[g.id]?.[it.id] !== undefined));
      if (!mandatoryItems.length || !mandatorySelected) return fail("Veuillez choisir au moins un accompagnement obligatoire (viande ou poisson).", groups.find((g) => g.role === "extra")?.id);
    }
    const summary = options.map((o) => (o.free ? `${o.label} (Gratuit)` : o.amount ? `${o.label} (${fcfa(o.amount)})` : o.label)).join(" · ");
    const common = { productId: p._id, name: p.name, baseUnit: range && !hasVariants && !availablePortionFormats.length ? dishUnit : undefined, image: media.find((u) => !/\.(mp4|webm|mov)(\?.*)?$/i.test(u)), section: p.section, options, variantLabel: summary || undefined };
    const added = availablePortionFormats.length
      ? addMany(selectedPortionFormats.map((fmt) => ({ ...common, price: fmt.price * portionCounts[fmt.id] + extras, portionFormatId: fmt.id, portionFormatName: fmt.name, portionCount: portionCounts[fmt.id] })), qty)
      : add({ ...common, price: unit }, qty);
    if (added) { setDone(true); setTimeout(() => setDone(false), 1800); }
  }
  const PD_CSS = `.pd{display:grid;gap:1rem}
.pd-media{position:relative;width:100%;aspect-ratio:16/10;max-height:230px;border-radius:16px;overflow:hidden;background:var(--sand)}
.pd-media .ph{position:absolute;inset:0;display:grid;place-items:center;font-size:3.5rem}
.pd-main{display:grid;gap:.7rem;min-width:0}
.pd-title{margin:0;font-size:1.55rem}
.pd-meta{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem}.pd-price{font-size:1.35rem;font-weight:900}.pd-price.fixed{color:#15803d}.pd-price.range{color:#dc2626}
.pd-desc{margin:0;color:#4a3a2e;line-height:1.5;white-space:pre-line;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pd-desc.open{display:block;-webkit-line-clamp:unset}
.pd-more{border:0;background:none;color:var(--flame);font-weight:800;padding:.2rem 0;cursor:pointer;font:inherit}
.pd-h{font-size:1.1rem;margin:.4rem 0 0}
.pd-mode{display:grid;grid-template-columns:1fr 1fr;gap:.4rem;padding:.3rem;background:var(--sand);border-radius:13px}.pd-mode button{border:0;border-radius:10px;padding:.65rem .5rem;background:transparent;font:inherit;font-weight:800;color:var(--brown);cursor:pointer}.pd-mode button.on{background:#fff;box-shadow:0 2px 8px #00000012;color:var(--flame)}
.pd-preset{display:flex;align-items:center;gap:.65rem;width:100%;text-align:left;border:1px solid var(--line);border-radius:12px;background:#fff;padding:.55rem;cursor:pointer}.pd-preset.on{border:2px solid var(--flame);background:#fff7f0}.pd-preset img,.pd-preset-ph{width:58px;height:58px;flex:none;object-fit:cover;border-radius:9px;background:var(--sand);display:grid;place-items:center}.pd-preset-info{display:grid;gap:.15rem;flex:1;min-width:0}.pd-preset-info small{color:var(--muted);font-size:.75rem;line-height:1.25}.pd-preset-price{white-space:nowrap;color:var(--flame);font-size:.9rem}
.pd-dish{display:flex;align-items:center;gap:.7rem;padding:.55rem .7rem;border:2px solid var(--flame);border-radius:14px;background:#fff4ec}
.pd-dish img,.pd-dish .ph{width:46px;height:46px;border-radius:10px;object-fit:cover;flex:none;display:grid;place-items:center;background:var(--sand)}
.pd-dish small{display:block;color:var(--muted);font-size:.76rem}
.pdg{border:1px solid var(--line);border-radius:14px;background:#fff;overflow:hidden}
.pdg-h{display:flex;align-items:center;gap:.6rem;width:100%;padding:.7rem .85rem;color:var(--ink)}
.pdg-n{flex:none;width:24px;height:24px;border-radius:50%;background:var(--brown);color:#fff;font-size:.78rem;font-weight:800;display:grid;place-items:center}
.pdg.flash{border-color:var(--red);box-shadow:0 0 0 3px rgba(185,28,28,.28)}
.pd-todo{margin:0;font-size:.85rem;color:var(--muted)}
.pdg-t{flex:1;min-width:0;display:grid}.pdg-t small{color:var(--muted);font-size:.76rem}
.pdg-req,.pdg-opt{flex:none;font-size:.68rem;font-weight:800;padding:.1rem .5rem;border-radius:99px}.pdg-req{background:#ffedd5;color:#c2410c}.pdg-opt{background:#dcfce7;color:#166534}
.pdg-c{flex:none;min-width:22px;height:22px;border-radius:99px;background:var(--flame);color:#fff;font-size:.74rem;font-weight:800;display:grid;place-items:center}
.pdg-b{padding:0 .6rem .7rem;display:grid;gap:.45rem}
.pd .acc{display:block;border-radius:12px}.pd .acc-main{padding:.45rem .6rem;gap:.55rem}
.pd .acc-main img,.pd .acc-main .ph{width:46px;height:46px;border-radius:9px}
.pd .acc-txt strong{font-size:.95rem;line-height:1.2}.pd .acc-txt small{font-size:.74rem;line-height:1.25}
.pd .variant-price{display:block;font-size:.98rem!important;font-weight:900!important;margin-top:.2rem}.pd .variant-price.fixed{color:#15803d}.pd .variant-price.range{color:#dc2626}.pd .acc-description{padding:0 .75rem .55rem 3.55rem}.pd .acc-description p{margin:0;color:var(--muted);font-size:.8rem;line-height:1.4;white-space:pre-line}.pd .acc-description p.clamped{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.pd .acc-description button{border:0;background:none;padding:.25rem 0 0;color:var(--flame);font:inherit;font-size:.78rem;font-weight:800;cursor:pointer}
.pd-bar{display:grid;grid-template-columns:1fr auto;gap:.5rem .8rem;align-items:center;position:sticky;bottom:calc(64px + env(safe-area-inset-bottom));z-index:40;background:#fff;border:1px solid var(--line);border-radius:16px;padding:.7rem .8rem;box-shadow:0 -8px 22px rgba(59,36,24,.14)}
.pd-bar .btn{grid-column:1/-1}.pd-quantity{min-width:90px}.pd-quantity label{font-size:.72rem;margin:0 0 .2rem}.pd-quantity input{padding:.45rem .5rem;text-align:center}.pd-tot small{display:block;color:var(--muted);font-size:.76rem}.pd-tot strong{font-size:1.2rem}
.pd-portions-panel{padding:.65rem .75rem}.pd-formats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.4rem;margin-top:.5rem}
.pd-format-card{min-width:0;border:1px solid var(--line);border-radius:11px;background:#fff;overflow:hidden}.pd-format-card.on{border:2px solid var(--flame);background:#fff5ec}.pd-format{display:flex;width:100%;flex-direction:column;align-items:flex-start;gap:.12rem;min-width:0;padding:.55rem .65rem;border:0;background:transparent;color:var(--ink);font:inherit;text-align:left;cursor:pointer}
.pd-format strong{font-size:.84rem;line-height:1.2}.pd-format small{font-size:.78rem;color:var(--muted)}
.pd-format-select{font-size:.72rem;font-weight:800;color:var(--flame);margin-top:.2rem}.pd-portion-row{display:flex;align-items:center;justify-content:space-between;gap:.45rem;flex-wrap:wrap;padding:.5rem .6rem;border-top:1px solid var(--line);background:#fff}.pd-portion-row>span{font-size:.78rem;font-weight:700}.pd-portion-row .pd-portion-stepper{margin:0}.pd-portion-row>strong{font-size:.82rem;color:var(--flame)}.pd-portions-hint{margin:.55rem 0 0;color:var(--muted);font-size:.78rem}
.pd-portion-stepper{display:flex;align-items:center;gap:.55rem;margin-top:.55rem}
.pd-portion-stepper button{width:36px;height:36px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--brown);font-size:1.25rem;font-weight:900;cursor:pointer}
.pd-portion-stepper button:disabled{opacity:.4;cursor:not-allowed}
.pd-portion-stepper output{min-width:78px;text-align:center;font-weight:900}
.pd-portion-stepper small{display:block;color:var(--muted);font-size:.7rem;font-weight:500}

@media(min-width:900px){.pd{grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);align-items:start;gap:1.5rem}.pd-media{aspect-ratio:4/3;max-height:none;position:sticky;top:90px}.pd-bar{grid-column:2}}
@media(min-width:1080px){.pd-bar{bottom:12px}}`;
  const longDesc = (p.description || "").length > 140;
  const hint = (g: OptionGroup) => (g.role === "variant" ? (g.multiple ? "Choisissez une ou plusieurs variantes" : "Choisissez une seule variante") : g.multiple ? "Plusieurs choix possibles" : "Un seul choix");
  return (
    <div className="pd">
      <style dangerouslySetInnerHTML={{ __html: PD_CSS }} />
      <div className="pd-media">{media.length ? <Slides images={media} allowSound expandVideo /> : <div className="ph">{p.section === "restaurant" ? "🍛" : "🌴"}</div>}</div>

      <div className="pd-main">
        <h1 className="pd-title">{p.name}</h1>
        <div className="pd-meta">
          <strong className={`pd-price ${!hasVariants && isRange(p) ? "range" : "fixed"}`}>{p.composedDishes?.length ? "Recettes du restaurant disponibles" : hasVariants ? "Prix selon variante" : priceLabel(p)}</strong>{!p.composedDishes?.length && !hasVariants && isPromo(p) && <s className="muted">{fcfa(p.price)}</s>}
          <span className={out ? "badge off" : "badge ok"}>{out ? "Indisponible" : "Disponible"}</span>{p.format && <span className="pill">{p.format}</span>}
        </div>
        {p.description && <div><p className={`pd-desc ${descOpen ? "open" : ""}`}>{p.description}</p>{longDesc && <button type="button" className="pd-more" onClick={() => setDescOpen(!descOpen)}>{descOpen ? "Réduire" : "Lire la suite"}</button>}</div>}

        <h2 className="pd-h">Votre commande</h2>
        {p.composedDishes?.length ? <div className="pd-mode">
          <button type="button" className={orderMode === "ready" ? "on" : ""} onClick={() => setOrderMode("ready")}>Plats déjà composés</button>
          <button type="button" className={orderMode === "custom" ? "on" : ""} onClick={() => setOrderMode("custom")}>Composer mon plat</button>
        </div> : null}
        {orderMode === "ready" && p.composedDishes?.length ? <section id="grp-presets" className={`pdg ${flash === "presets" ? "flash" : ""}`}>
          <div className="pdg-h"><span className="pdg-n">✓</span><span className="pdg-t"><strong>Choisissez une recette du restaurant</strong><small>Composition et prix déjà définis par le restaurant</small></span></div>
          <div className="pdg-b">{p.composedDishes.map((d) => <button key={d.id} type="button" className={`pd-preset ${presetId === d.id ? "on" : ""}`} onClick={() => setPresetId(d.id)}>
            {d.image ? <img src={d.image} alt="" /> : <span className="pd-preset-ph">🍽️</span>}
            <span className="pd-preset-info"><strong>{d.name}</strong>{d.description && <small>{d.description}</small>}<small>{d.components.join(" · ")}</small></span><strong className="pd-preset-price">{fcfa(d.price)}</strong>
          </button>)}</div>
        </section> : null}
        {orderMode === "custom" ? <>
        {groups.length > 0 && <p className="pd-todo">À compléter : {groups.map((g) => g.label + (g.required ? " *" : "")).join(" · ")}</p>}
        <div className="pd-dish">
          {media[0] && !/\.(mp4|webm|mov)(\?.*)?$/i.test(media[0]) ? <img src={media[0]} alt="" /> : <span className="ph">🍽️</span>}
          <span><strong>✓ {p.name}</strong><small>Sélectionné automatiquement — choisissez la quantité en bas</small></span>
        </div>
        {range && <div id="grp-dish" className={`pdg ${flash === "dish" ? "flash" : ""}`} style={{ padding: ".7rem .85rem" }}><label htmlFor="amt" style={{ marginTop: 0 }}>Montant souhaité pour le plat (FCFA) — entre {fcfa(p.price)} et {fcfa(p.priceMax as number)}</label>
          <input id="amt" type="number" inputMode="numeric" min={p.price} max={p.priceMax as number} step={50} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>}

        {groups.map((g, gi) => {
          const n = Object.keys(sel[g.id] || {}).length;
          return (
            <section key={g.id} id={`grp-${g.id}`} className={`pdg ${flash === g.id ? "flash" : ""}`}>
              <div className="pdg-h">
                <span className="pdg-n">{gi + 1}</span>
                <span className="pdg-t"><strong>{g.label}</strong><small>{g.role === "extra" && p.requireMandatoryExtra ? "Choisissez au moins un élément marqué obligatoire" : hint(g)}</small></span>
                <span className={g.required ? "pdg-req" : "pdg-opt"}>{g.required ? "Obligatoire" : "Facultatif"}</span>
                {n > 0 && <span className="pdg-c">{n}</span>}
              </div>
              <div className="pdg-b">
                {g.items.map((it) => {
                  const on = sel[g.id]?.[it.id] !== undefined; const k = itemKind(it);
                  return (
                    <div key={it.id} className={`acc ${on ? "on" : ""}`}>
                      <button type="button" className="acc-main" onClick={() => toggle(g, it)} aria-pressed={on}>
                        <span className={`acc-ind ${g.multiple ? "sq" : ""}`}>{on ? "✓" : ""}</span>
                        {it.image ? <img src={it.image} alt={it.label} loading="lazy" /> : <span className="ph">🍽️</span>}
                        <span className="acc-txt"><strong>{it.label}</strong>
                          {(p.requireMandatoryExtra && it.requiredForOrder) ? <small>Obligatoire au moins un choix</small> : it.free === true ? <small>Gratuit</small> : k === "none" ? <small>Inclus</small> : k === "fixed" ? <small className={g.role === "variant" ? "variant-price fixed" : ""}>{`${g.role === "variant" ? "" : "+ "}${fcfa(it.priceMin as number)}`}</small> : <small className={g.role === "variant" ? "variant-price range" : ""}>{`De ${fcfa(it.priceMin as number)} à ${fcfa(it.priceMax as number)}`}</small>}</span>
                      </button>
                      {g.role === "variant" && it.description && (() => { const key = `${g.id}:${it.id}`; const expanded = Boolean(expandedVariants[key]); return <div className="acc-description"><p className={expanded ? "" : "clamped"}>{it.description}</p>{it.description.length > 55 && <button type="button" onClick={() => setExpandedVariants((prev) => ({ ...prev, [key]: !prev[key] }))}>{expanded ? "Voir moins" : "Voir plus"}</button>}</div>; })()}
                      {on && k === "range" && !(g.role === "variant" && it.portionFormats?.length) && <div className="acc-amt"><label>Votre montant pour « {it.label} » (FCFA)</label>
                        <input type="number" inputMode="numeric" min={it.priceMin as number} max={it.priceMax as number} step={50} value={sel[g.id][it.id]} onChange={(e) => setAmt(g, it, e.target.value)} /></div>}
                    </div>);
                })}
              </div>
            </section>);
        })}
        {availablePortionFormats.length > 0 && <section className="pdg pd-portions-panel">
          <div className="pdg-h" style={{ padding: 0, border: 0, background: "transparent" }}>
            <span className="pdg-t"><strong>Choisissez votre portion</strong><small>Les formats et leurs prix sont affichés séparément.</small></span>
          </div>
          <div className="pd-formats" role="group" aria-label="Formats de portions">
            {availablePortionFormats.map((fmt) => {
              const count = portionCounts[fmt.id] || 0;
              return <div key={fmt.id} className={`pd-format-card ${count > 0 ? "on" : ""}`}>
                <button type="button" className="pd-format" aria-pressed={count > 0} onClick={() => setPortionCounts((prev) => {
                  if (prev[fmt.id]) { const next = { ...prev }; delete next[fmt.id]; return next; }
                  return { ...prev, [fmt.id]: 1 };
                })}>
                  <strong>{fmt.name}</strong><small>{fcfa(fmt.price)} / portion</small>
                  <span className="pd-format-select">{count > 0 ? "✓ Sélectionné" : "＋ Ajouter ce format"}</span>
                </button>
                {count > 0 && <div className="pd-portion-row">
                  <span>Quantité de {fmt.name}</span>
                  <div className="pd-portion-stepper">
                    <button type="button" aria-label={`Diminuer ${fmt.name}`} disabled={count <= 1} onClick={() => setPortionCounts((prev) => ({ ...prev, [fmt.id]: Math.max(1, count - 1) }))}>−</button>
                    <output aria-live="polite">{count}<small>portion(s)</small></output>
                    <button type="button" aria-label={`Augmenter ${fmt.name}`} disabled={count >= 30} onClick={() => setPortionCounts((prev) => ({ ...prev, [fmt.id]: Math.min(30, count + 1) }))}>+</button>
                  </div>
                  <strong>{fcfa(fmt.price * count)}</strong>
                </div>}
              </div>;
            })}
          </div>
          <p className="pd-portions-hint">Vous pouvez choisir plusieurs formats. Chaque format a son propre compteur.</p>
        </section>}
        {msg && <div id="pd-msg" className="err" role="alert" style={{ margin: 0 }}>{msg}</div>}
        </> : null}
      </div>

      <div className="pd-bar">
        {out ? <button className="btn btn-ghost" disabled>Indisponible</button> : (
          <>
            <div className="pd-tot"><small>Total ({qty} × {fcfa(unit)})</small><strong>{fcfa(unit * qty)}</strong></div>
            <div className="pd-quantity"><label htmlFor="pd-qty">Quantité générale</label><input id="pd-qty" type="number" inputMode="numeric" min={1} max={30} step={1} value={qty} onChange={(e) => setQty(Math.min(30, Math.max(1, Number(e.target.value) || 1)))} /></div>
            <button type="button" className="btn btn-primary" onClick={click}>{done ? <><Check size={18} /> Ajouté au panier</> : <><ShoppingBasket size={18} /> Ajouter au panier</>}</button>
          </>)}
      </div>
    </div>
  );
}