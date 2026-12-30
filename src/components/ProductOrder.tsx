"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ShoppingBasket, Mic, Square } from "lucide-react";
import { useCart, type CartOption } from "./CartProvider";
import { Slides } from "./Slides";
import type { OptionGroup, OptionItem, Product } from "@/lib/types";
import { groupsOf, itemKind } from "@/lib/options";
import { effectivePrice, fcfa, isPromo, isRange, priceLabel } from "@/lib/pricing";

type Sel = Record<string, Record<string, string>>; // groupe -> accompagnement -> montant saisi (texte)
type AiOrderResponse = { error?: string; composedDishId?: string; options?: { groupId: string; itemId: string; amount?: number }[]; portionFormatIds?: string[]; unitPrice?: number; quantity?: number; needsManual?: unknown[]; corrections?: unknown[] };
type ProductSpeechRecognition = { lang: string; interimResults: boolean; continuous?: boolean; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string; isFinal?: boolean }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };

export function ProductOrder({ p, aiEnabled = false, classicModeEnabled = false, initialAiRequest = "" }: { p: Product; aiEnabled?: boolean; classicModeEnabled?: boolean; initialAiRequest?: string }) {
  const { add } = useCart();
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
  const [qty, setQty] = useState("1");
  const qtyNumber = Math.min(30, Math.max(1, Number(qty) || 1));
  const [selectedPortionFormatIds, setSelectedPortionFormatIds] = useState<string[]>([]);
  const [selectedVariantFormatsState, setSelectedVariantFormats] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState(""); const [done, setDone] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [expandedVariants, setExpandedVariants] = useState<Record<string, boolean>>({});
  const [flash, setFlash] = useState<string | null>(null);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiMessage, setAiMessage] = useState("");
  const [micListening, setMicListening] = useState(false);
  const speechRef = useRef<ProductSpeechRecognition | null>(null);
  const keepMicOpen = useRef(false);
  const finalProductSpeechCount = useRef(0);
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialAiProcessed = useRef(false);
  const aiNoticeRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const [guidedMode, setGuidedMode] = useState(false);
  const [guidedStep, setGuidedStep] = useState(0);
  const out = !p.available || (typeof p.stock === "number" && p.stock <= 0);
  const guidedSteps = [
    ...(range ? [{ id: "dish", label: "Prix du plat" }] : []),
    ...groups.map((g) => ({ id: `group:${g.id}`, label: g.label })),
    ...(!hasVariants && (p.portionFormats?.length || 0) > 0 ? [{ id: "portions", label: "Format de portion" }] : []),
    { id: "quantity", label: "Quantité" }, { id: "summary", label: "Récapitulatif" },
  ];
  const currentStep = guidedSteps[Math.min(guidedStep, guidedSteps.length - 1)];
  const guidedLast = guidedStep >= guidedSteps.length - 1;
  const visibleGroups = guidedMode && currentStep?.id.startsWith("group:") ? groups.filter((g) => currentStep.id === `group:${g.id}`) : guidedMode ? [] : groups;
  const guidedHint = currentStep?.id === "dish" ? "Indiquez le montant que vous souhaitez payer dans l'intervalle proposé."
    : currentStep?.id === "portions" ? "Sélectionnez un ou plusieurs formats de portion."
    : currentStep?.id === "quantity" ? "Indiquez combien de fois vous souhaitez commander ce plat."
    : currentStep?.id === "summary" ? "Vérifiez vos choix et le montant estimé avant l'ajout au panier."
    : currentStep?.id.startsWith("group:") ? "Choisissez les éléments souhaités, puis passez à l'étape suivante."
    : "Suivez les étapes pour composer votre plat.";

  useEffect(() => () => { keepMicOpen.current = false; if (silenceTimer.current) clearTimeout(silenceTimer.current); speechRef.current?.stop(); }, []);
  useEffect(() => { if (aiError || aiMessage) aiNoticeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [aiError, aiMessage]);
  useEffect(() => { if (done) successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [done]);

  const amountOf = (it: OptionItem, text: string) => { const k = itemKind(it); return k === "none" ? 0 : k === "fixed" ? (it.priceMin as number) : Number(text); };
  // Avec plusieurs variantes, le prix de chaque variante sélectionnée s'additionne.
  const selectedVariants = vg ? vg.items.filter((it) => sel[vg.id]?.[it.id] !== undefined) : [];
  const vPriced = selectedVariants.length > 0 && selectedVariants.every((it) => Boolean(it.portionFormats?.length) || itemKind(it) !== "none");
  const extras = groups.reduce((s, g) => (g.role === "variant" ? s : s + g.items.reduce((t, it) => { const t0 = sel[g.id]?.[it.id]; return t0 === undefined ? t : t + (amountOf(it, t0) || 0); }, 0)), 0);
  const selectedVariantFormats = selectedVariants.flatMap((it) =>
    (it.portionFormats || []).filter((fmt) => (selectedVariantFormatsState[it.id] || []).includes(fmt.id))
      .map((fmt) => ({ ...fmt, variantId: it.id, variantLabel: it.label }))
  );
  const variantsNeedFormat = selectedVariants.filter((it) => Boolean(it.portionFormats?.length));
  const missingVariantFormats = variantsNeedFormat.some((it) => !(selectedVariantFormatsState[it.id]?.length));
  const variantPrice = selectedVariants.reduce((total, it) => {
    if (it.portionFormats?.length) return total;
    return total + amountOf(it, sel[vg!.id][it.id]);
  }, 0);
  const dishUnit = hasVariants
    ? (vPriced && !missingVariantFormats ? variantPrice + selectedVariantFormats.reduce((sum, fmt) => sum + fmt.price, 0) : 0)
    : range ? Number(amount) : effectivePrice(p);
  const availablePortionFormats = !hasVariants ? p.portionFormats || [] : [];
  const selectedPortionFormats = availablePortionFormats.filter((f) => selectedPortionFormatIds.includes(f.id));
  const portionBase = availablePortionFormats.length ? selectedPortionFormats.reduce((sum, f) => sum + f.price, 0) : dishUnit;
  const unit = orderMode === "ready" && selectedPreset ? selectedPreset.price : (Number.isFinite(portionBase) ? portionBase : 0) + (availablePortionFormats.length ? extras * selectedPortionFormats.length : hasVariants && selectedVariantFormats.length ? extras * selectedVariantFormats.length : extras);
  const formatSelectionIncomplete = hasVariants && missingVariantFormats;
  const totalReady = !formatSelectionIncomplete && (!availablePortionFormats.length || selectedPortionFormats.length > 0);

  function toggle(g: OptionGroup, it: OptionItem) {
    if (g.role === "variant") {
      setSelectedPortionFormatIds([]);
      setSelectedVariantFormats((prev) => { const next = { ...prev }; delete next[it.id]; return next; });
    }
    setSel((prev) => {
      const cur = { ...(prev[g.id] || {}) };
      if (cur[it.id] !== undefined) { if (!g.multiple && g.required) return prev; delete cur[it.id]; }
      else { if (!g.multiple) for (const k of Object.keys(cur)) delete cur[k]; cur[it.id] = typeof it.priceMin === "number" ? String(it.priceMin) : ""; }
      return { ...prev, [g.id]: cur };
    });
    if (g.role === "variant" && it.portionFormats?.length) {
      const wasSelected = sel[g.id]?.[it.id] !== undefined;
      if (!wasSelected) setTimeout(() => document.getElementById(`formats-${it.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
    }
  }
  function setAmt(g: OptionGroup, it: OptionItem, v: string) { setSel((prev) => ({ ...prev, [g.id]: { ...(prev[g.id] || {}), [it.id]: v } })); }

  // Affiche l'erreur ET fait défiler la page jusqu'au groupe concerné (surligné quelques secondes).
  function fail(m: string, id?: string) {
    setMsg(m); setFlash(id || null);
    setTimeout(() => document.getElementById(id ? `grp-${id}` : "pd-msg")?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFlash(null), 2600);
  }

  async function askAi(requestText = aiText) {
    const request = requestText.trim();
    if (!aiEnabled || !request || aiBusy) return;
    setAiText(request); setAiBusy(true); setAiError(""); setAiMessage("");
    let response: Response;
    let data: AiOrderResponse = {};
    try {
      response = await fetch("/api/ai/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
          productId: p._id,
          text: request,
          currentSelection: {
            quantity: qtyNumber,
            options: groups.flatMap((group) => group.items.filter((item) => sel[group.id]?.[item.id] !== undefined).map((item) => ({
              groupId: group.id, itemId: item.id,
              ...(Number.isFinite(Number(sel[group.id][item.id])) && sel[group.id][item.id] !== "" ? { amount: Number(sel[group.id][item.id]) } : {})
            }))),
            portionFormatIds: [...new Set([...selectedPortionFormatIds, ...Object.values(selectedVariantFormatsState).flat()])],
            ...(selectedPreset ? { composedDishId: selectedPreset.id } : {}),
            ...(range && Number.isFinite(Number(amount)) ? { unitPrice: Number(amount) } : {}),
          }
        }) });
      data = await response.json().catch(() => ({} as AiOrderResponse));
    } catch {
      setAiBusy(false); setAiError("L'assistant n'a pas pu être contacté. Vérifiez votre connexion puis réessayez."); return;
    }
    setAiBusy(false);
    if (!response.ok) { setAiError(data.error || "Aide IA momentanément indisponible. Vous pouvez continuer manuellement."); return; }
    if (data.composedDishId) {
      setOrderMode("ready"); setPresetId(data.composedDishId);
    } else {
      setOrderMode("custom");
      const next: Sel = {};
      for (const option of data.options || []) {
        const group = groups.find((item) => item.id === option.groupId);
        const item = group?.items.find((entry) => entry.id === option.itemId);
        if (!group || !item) continue;
        next[option.groupId] = { ...(next[option.groupId] || {}), [option.itemId]: String(option.amount ?? item.priceMin ?? "") };
      }
      setSel(next);
      const selectedVariants = (data.options || []).filter((option) => groups.find((group) => group.id === option.groupId)?.role === "variant");
      if (selectedVariants.length) {
        const byVariant: Record<string, string[]> = {};
        for (const variant of selectedVariants) {
          const item = groups.find((group) => group.id === variant.groupId)?.items.find((entry) => entry.id === variant.itemId);
          const ids = (data.portionFormatIds || []).filter((id) => item?.portionFormats?.some((format) => format.id === id));
          if (ids.length) byVariant[variant.itemId] = ids;
        }
        setSelectedPortionFormatIds([]); setSelectedVariantFormats(byVariant);
      } else {
        setSelectedVariantFormats({}); setSelectedPortionFormatIds(data.portionFormatIds || []);
      }
      setAmount(typeof data.unitPrice === "number" ? String(data.unitPrice) : String(p.price));
    }
    setQty(String(Math.min(30, Math.max(1, Number(data.quantity) || 1))));
    const pending = Array.isArray(data.needsManual) ? data.needsManual.filter((value): value is string => typeof value === "string") : [];
    const corrections = Array.isArray(data.corrections) ? data.corrections.filter((value): value is string => typeof value === "string") : [];
    setAiMessage([corrections.join(" "), pending.length ? `À compléter : ${pending.join(" · ")}` : "Vos choix ont été préremplis. Vérifiez-les avant de les ajouter au panier."].filter(Boolean).join(" "));
    if (guidedMode) setGuidedStep(0);
  }

  useEffect(() => {
    if (aiEnabled && initialAiRequest.trim() && !initialAiProcessed.current) {
      initialAiProcessed.current = true;
      void askAi(initialAiRequest);
    }
    // Demande envoyée par l'assistant de profil : traitement unique à l'arrivée sur la fiche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dictate() {
    type SpeechWindow = Window & { SpeechRecognition?: new () => ProductSpeechRecognition; webkitSpeechRecognition?: new () => ProductSpeechRecognition };
    const browser = window as SpeechWindow;
    const Speech = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Speech) { setAiError("La dictée vocale n'est pas prise en charge par ce navigateur. Vous pouvez écrire votre demande."); return; }
    if (micListening) {
      keepMicOpen.current = false;
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      speechRef.current?.stop(); setMicListening(false); return;
    }
    const recognition = new Speech();
    const baseText = aiText.trim();
    let lastTranscript = "";
    let restartTimer: number | null = null;
    speechRef.current = recognition; keepMicOpen.current = true; finalProductSpeechCount.current = 0;
    recognition.lang = "fr-FR"; recognition.interimResults = true; recognition.continuous = true;
    const stopAfterSilence = () => {
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      silenceTimer.current = setTimeout(() => {
        keepMicOpen.current = false;
        if (restartTimer) clearTimeout(restartTimer);
        recognition.stop(); setMicListening(false);
      }, 3000);
    };
    recognition.onresult = (event) => {
      const results = Array.from(event.results);
      lastTranscript = results.map((item) => item[0]?.transcript || "").join(" ").trim();
      finalProductSpeechCount.current = results.filter((item) => item[0]?.isFinal).length;
      if (lastTranscript) setAiText(`${baseText}${baseText ? " " : ""}${lastTranscript}`);
      stopAfterSilence();
    };
    recognition.onerror = () => {
      if (silenceTimer.current) clearTimeout(silenceTimer.current);
      keepMicOpen.current = false;
      setAiError("La reconnaissance vocale n'a pas abouti. Vérifiez l'autorisation du microphone et réessayez.");
      setMicListening(false);
    };
    recognition.onend = () => {
      if (keepMicOpen.current) {
        if (lastTranscript) setAiText(`${baseText}${baseText ? " " : ""}${lastTranscript}`);
        restartTimer = window.setTimeout(() => {
          if (keepMicOpen.current && speechRef.current === recognition) {
            try { recognition.start(); } catch {
              keepMicOpen.current = false;
              if (silenceTimer.current) clearTimeout(silenceTimer.current);
              setMicListening(false);
              setAiError("La dictée s'est interrompue. Le texte déjà reconnu a été conservé.");
            }
          }
        }, 250);
      } else {
        if (silenceTimer.current) clearTimeout(silenceTimer.current);
        setMicListening(false); speechRef.current = null;
        if (lastTranscript) setAiText(`${baseText}${baseText ? " " : ""}${lastTranscript}`);
      }
    };
    setAiError(""); setMicListening(true); stopAfterSilence();
    try { recognition.start(); } catch {
      keepMicOpen.current = false; if (silenceTimer.current) clearTimeout(silenceTimer.current);
      setMicListening(false); speechRef.current = null;
      setAiError("Impossible de démarrer le microphone. Vérifiez son autorisation dans le navigateur.");
    }
  }

  function click() {
    setMsg("");
    if (!qty.trim() || !Number.isInteger(Number(qty)) || Number(qty) < 1) { fail("Veuillez saisir une quantité comprise entre 1 et 30."); return; }
    if (orderMode === "ready") {
      if (!selectedPreset) return fail("Choisissez un plat déjà composé.", "presets");
      if (add({ productId: p._id, name: p.name, price: selectedPreset.price, image: selectedPreset.image || media.find((u) => !/\.(mp4|webm|mov)(\?.*)?$/i.test(u)), section: p.section, options: [], variantLabel: selectedPreset.name, composedDishId: selectedPreset.id, composedDishName: selectedPreset.name, composedDishDescription: selectedPreset.description || "", composedDishComponents: selectedPreset.components }, qtyNumber)) { setDone(true); setTimeout(() => setDone(false), 1800); } return;
    }
    if (hasVariants && vg?.required && (!selectedVariants.length || !vPriced)) return fail("Veuillez choisir au moins une variante dont le prix est correctement configuré.", vg?.id);
    if (hasVariants && selectedVariants.length > 0 && !vPriced) return fail("Vérifiez le prix des variantes sélectionnées.", vg?.id);
    if (missingVariantFormats) {
      const missing = variantsNeedFormat.find((it) => !(selectedVariantFormatsState[it.id]?.length));
      return fail(`Veuillez choisir un format pour la variante « ${missing?.label || "sélectionnée"} ».`, vg?.id);
    }
    if (availablePortionFormats.length && !selectedPortionFormats.length) return fail("Veuillez choisir au moins un format de portion.");
    if (range && (!Number.isInteger(dishUnit) || dishUnit < p.price || dishUnit > (p.priceMax as number))) return fail(`Entrez un montant entre ${fcfa(p.price)} et ${fcfa(p.priceMax as number)}.`, "dish");
    const options: CartOption[] = [];
    for (const g of groups) {
      const chosen = g.items.filter((it) => sel[g.id]?.[it.id] !== undefined);
      if (g.required && !chosen.length) return fail(`Veuillez choisir : ${g.label}.`, g.id);
      for (const it of chosen) {
        const k = itemKind(it); const a = amountOf(it, sel[g.id][it.id]);
        if (k === "range" && !(g.role === "variant" && it.portionFormats?.length) && (!Number.isInteger(a) || a < (it.priceMin as number) || a > (it.priceMax as number))) return fail(`« ${it.label} » : entrez un montant entre ${fcfa(it.priceMin as number)} et ${fcfa(it.priceMax as number)}.`, g.id);
        options.push({ groupId: g.id, groupLabel: g.label, itemId: it.id, label: it.label, ...(g.role ? { role: g.role } : {}), ...(it.free === true ? { free: true } : {}), ...(k === "none" ? {} : { amount: a }) });
      }
    }
    if (p.requireMandatoryExtra) {
      const mandatoryItems = groups.filter((g) => g.role === "extra").flatMap((g) => g.items.filter((it) => it.requiredForOrder));
      const mandatorySelected = groups.some((g) => g.role === "extra" && g.items.some((it) => it.requiredForOrder && sel[g.id]?.[it.id] !== undefined));
      if (!mandatoryItems.length || !mandatorySelected) return fail("Veuillez choisir au moins un accompagnement obligatoire (viande ou poisson).", groups.find((g) => g.role === "extra")?.id);
    }
    const summary = options.map((o) => (o.free ? `${o.label} (Gratuit)` : o.amount ? `${o.label} (${fcfa(o.amount)})` : o.label)).join(" · ");
    const common = { productId: p._id, name: p.name, baseUnit: range && !hasVariants && !availablePortionFormats.length ? dishUnit : undefined, image: media.find((u) => !/\.(mp4|webm|mov)(\?.*)?$/i.test(u)), section: p.section, options, variantLabel: summary || undefined };
    const formatsForCart = hasVariants ? selectedVariantFormats.map((fmt) => ({ id: fmt.id, name: `${fmt.variantLabel} — ${fmt.name}`, price: fmt.price })) : selectedPortionFormats.map((fmt) => ({ id: fmt.id, name: fmt.name, price: fmt.price }));
    const variantPortionGroups = hasVariants ? selectedVariants.map((variant) => {
      const chosenFormats = (variant.portionFormats || []).filter((fmt) => (selectedVariantFormatsState[variant.id] || []).includes(fmt.id));
      return { variantId: variant.id, variantLabel: variant.label, basePrice: chosenFormats.length ? 0 : amountOf(variant, sel[vg!.id][variant.id]), formats: chosenFormats.map((fmt) => ({ id: fmt.id, name: fmt.name, price: fmt.price })) };
    }) : undefined;
    const added = formatsForCart.length
      ? add({ ...common, price: unit, portionFormats: formatsForCart, variantPortionGroups, portionExtraPrice: extras }, qtyNumber)
      : add({ ...common, price: unit, variantPortionGroups, portionExtraPrice: extras }, qtyNumber);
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
.pd-portions-panel{padding:.55rem .7rem}.pd-formats{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.35rem;margin-top:.45rem}
.pd-format{display:flex;align-items:center;gap:.5rem;min-width:0;width:100%;padding:.48rem .58rem;border:1px solid var(--line);border-radius:9px;background:#fff;color:var(--ink);font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,background .15s}
.pd-format.on{border-color:var(--flame);background:#fff7f0}.pd-format-check{flex:none;width:19px;height:19px;border:1px solid var(--line);border-radius:50%;display:grid;place-items:center;font-size:.72rem;font-weight:900;color:var(--flame)}.pd-format.on .pd-format-check{border-color:var(--flame);background:var(--flame);color:#fff}
.pd-format-info{display:grid;gap:.05rem;flex:1;min-width:0}.pd-format-info strong{font-size:.82rem;line-height:1.2}.pd-format-info small{font-size:.75rem;color:var(--muted)}.pd-format-state{font-size:.68rem;font-weight:800;color:var(--flame);white-space:nowrap}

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
        {aiEnabled && p.section === "restaurant" && <section className="pdg pd-ai">
          <strong className="pd-ai-title">Besoin d'aide pour choisir ?</strong>
          <p className="muted pd-ai-copy">Décrivez votre envie : l'IA prépare vos choix, à vérifier avant la commande.</p>
          <textarea rows={2} maxLength={1600} value={aiText} onChange={(e) => setAiText(e.target.value)} placeholder="Expliquez librement ce que vous souhaitez commander…" />
          <div style={{ display: "flex", gap: ".4rem", flexWrap: "wrap", marginTop: ".35rem" }}>
            <button type="button" className={`btn btn-light btn-sm ${micListening ? "active" : ""}`} style={micListening ? { background: "#2563eb", color: "#fff", borderColor: "#2563eb" } : undefined} aria-label={micListening ? "Arrêter la dictée" : "Dicter votre commande"} aria-pressed={micListening} title={micListening ? "Arrêter la dictée" : "Dicter votre commande"} onClick={dictate}>{micListening ? <Square size={14} fill="currentColor" /> : <Mic size={16} />} {micListening ? "Arrêter" : "Dicter"}</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={aiBusy || !aiText.trim()} onClick={() => void askAi()}>{aiBusy ? "Compréhension…" : "Comprendre et sélectionner"}</button>
          </div>
          {(aiError || aiMessage) && <div ref={aiNoticeRef}>{aiError && <p className="err" role="alert">{aiError}</p>}{aiMessage && <p className="muted" role="status">{aiMessage}</p>}</div>}
        </section>}
        {p.section === "restaurant" && !p.composedDishes?.length && (classicModeEnabled ? <div className="pd-mode" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <button type="button" className={!guidedMode ? "on" : ""} onClick={() => { setGuidedMode(false); setGuidedStep(0); }}>Mode classique</button>
          <button type="button" className={guidedMode ? "on" : ""} onClick={() => { setGuidedMode(true); setGuidedStep(0); }}>Je suis guidé</button>
        </div> : <button type="button" className="btn btn-sm btn-light" style={{ margin: ".2rem 0 .55rem", padding: ".4rem .7rem", fontSize: ".82rem" }} onClick={() => { setGuidedMode((v) => !v); setGuidedStep(0); }}>
          {guidedMode ? "Masquer le guide étape par étape" : "Afficher le guide étape par étape (facultatif)"}
        </button>)}
        {guidedMode && !p.composedDishes?.length && <section className="pdg" style={{ padding: ".45rem .65rem", marginBottom: ".55rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem", alignItems: "center" }}><strong>Étape {Math.min(guidedStep + 1, guidedSteps.length)} / {guidedSteps.length}</strong><span className="muted" style={{ fontSize: ".78rem" }}>{currentStep?.label}</span></div>
          <p className="muted" style={{ margin: ".18rem 0 0", fontSize: ".76rem" }}>{guidedHint}</p>
          <div style={{ height: 5, background: "var(--sand)", borderRadius: 99, overflow: "hidden", marginTop: ".45rem" }}><div style={{ height: "100%", width: `${((guidedStep + 1) / guidedSteps.length) * 100}%`, background: "var(--flame)" }} /></div>
          <div style={{ display: "flex", gap: ".5rem", marginTop: ".35rem" }}><button type="button" className="btn btn-light btn-sm" disabled={guidedStep === 0} onClick={() => setGuidedStep((v) => Math.max(0, v - 1))}>Retour à l'étape précédente</button></div>
        </section>}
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
        {range && (!guidedMode || currentStep?.id === "dish") && <div id="grp-dish" className={`pdg ${flash === "dish" ? "flash" : ""}`} style={{ padding: ".7rem .85rem" }}><label htmlFor="amt" style={{ marginTop: 0 }}>Montant souhaité pour le plat (FCFA) — entre {fcfa(p.price)} et {fcfa(p.priceMax as number)}</label>
          <input id="amt" type="number" inputMode="numeric" min={p.price} max={p.priceMax as number} step={50} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>}

        {visibleGroups.map((g, gi) => {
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
                      {g.role === "variant" && on && Boolean(it.portionFormats?.length) && <div id={`formats-${it.id}`} className="pd-portions-panel" style={{ margin: ".15rem .65rem .65rem 3.2rem", border: "1px solid var(--line)", borderRadius: 10, background: "#fffdf9" }}>
                        <strong style={{ fontSize: ".82rem" }}>Choisissez le format de {it.label}</strong>
                        <div className="pd-formats" role="group" aria-label={`Formats de ${it.label}`}>
                          {it.portionFormats!.map((fmt) => {
                            const selected = (selectedVariantFormatsState[it.id] || []).includes(fmt.id);
                            return <button key={fmt.id} type="button" aria-pressed={selected} className={`pd-format ${selected ? "on" : ""}`} onClick={() => setSelectedVariantFormats((prev) => {
                              const current = prev[it.id] || [];
                              return { ...prev, [it.id]: selected ? current.filter((id) => id !== fmt.id) : [...current, fmt.id] };
                            })}>
                              <span className="pd-format-check">{selected ? "✓" : "○"}</span>
                              <span className="pd-format-info"><strong>{fmt.name}</strong><small>{fcfa(fmt.price)}</small></span>
                              <span className="pd-format-state">{selected ? "Choisi" : "Choisir"}</span>
                            </button>;
                          })}
                        </div>
                      </div>}
                      {on && k === "range" && !(g.role === "variant" && it.portionFormats?.length) && <div className="acc-amt"><label>Votre montant pour « {it.label} » (FCFA)</label>
                        <input type="number" inputMode="numeric" min={it.priceMin as number} max={it.priceMax as number} step={50} value={sel[g.id][it.id]} onChange={(e) => setAmt(g, it, e.target.value)} /></div>}
                    </div>);
                })}
              </div>
            </section>);
        })}
        {availablePortionFormats.length > 0 && (!guidedMode || currentStep?.id === "portions") && <section className="pdg pd-portions-panel">
          <div className="pdg-h" style={{ padding: 0, border: 0, background: "transparent" }}>
            <span className="pdg-t"><strong>Choisissez votre format de portion</strong><small>Sélectionnez un ou plusieurs formats. Le prix de chaque format s’ajoute au total.</small></span>
          </div>
          <div className="pd-formats" role="group" aria-label="Formats de portions">
            {availablePortionFormats.map((fmt) => {
              const selected = selectedPortionFormatIds.includes(fmt.id);
              return <button key={fmt.id} type="button" className={`pd-format ${selected ? "on" : ""}`} aria-pressed={selected} onClick={() => setSelectedPortionFormatIds((prev) => selected ? prev.filter((id) => id !== fmt.id) : [...prev, fmt.id])}>
                <span className="pd-format-check">{selected ? "✓" : "○"}</span>
                <span className="pd-format-info"><strong>{fmt.name}</strong><small>{fcfa(fmt.price)}</small></span>
                <span className="pd-format-state">{selected ? "Choisi" : "Choisir"}</span>
              </button>;
            })}
          </div>
        </section>}
        {guidedMode && currentStep?.id === "quantity" && <section className="pdg" style={{ padding: ".8rem" }}><strong>Choisissez la quantité souhaitée</strong><p className="muted" style={{ margin: ".25rem 0 0" }}>La quantité se règle dans la barre de commande en bas de l'écran.</p></section>}
        {guidedMode && currentStep?.id === "summary" && <section className="pdg" style={{ padding: ".8rem" }}><strong>Vérifiez votre sélection</strong><p style={{ margin: ".35rem 0" }}>{groups.flatMap((g) => g.items.filter((it) => sel[g.id]?.[it.id] !== undefined).map((it) => `${g.label} : ${it.label}`)).join(" · ") || "Aucune option sélectionnée"}</p><p className="muted" style={{ margin: 0 }}>Quantité : {qty || "—"} · Total estimé : {fcfa(unit * qtyNumber)}</p></section>}
        {msg && <div id="pd-msg" className="err" role="alert" style={{ margin: 0 }}>{msg}</div>}
        </> : null}
      </div>

      <div className="pd-bar" ref={successRef}>
        {out ? <button className="btn btn-ghost" disabled>Indisponible</button> : (
          <>
            <div className="pd-tot"><small>{formatSelectionIncomplete ? "Choisissez les formats pour calculer le total" : `Total (${qtyNumber} × ${fcfa(unit)})`}</small><strong>{formatSelectionIncomplete ? "À calculer" : fcfa(unit * qtyNumber)}</strong></div>
            <div className="pd-quantity"><label htmlFor="pd-qty">Quantité générale</label><input id="pd-qty" type="number" inputMode="numeric" min={1} max={30} step={1} value={qty} onChange={(e) => { const value = e.target.value; if (value === "") { setQty(""); return; } if (/^\d+$/.test(value)) setQty(String(Math.min(30, Number(value)))); }} onBlur={() => setQty(String(qtyNumber))} /></div>
            <button type="button" className="btn btn-primary" onClick={() => guidedMode && !guidedLast ? setGuidedStep((v) => Math.min(guidedSteps.length - 1, v + 1)) : click()} disabled={!guidedMode && !totalReady}>{done ? <><Check size={18} /> Ajouté au panier</> : <><ShoppingBasket size={18} /> {guidedMode && !guidedLast ? "Continuer" : "Ajouter au panier"}</>}</button>
          </>)}
      </div>
    </div>
  );
}