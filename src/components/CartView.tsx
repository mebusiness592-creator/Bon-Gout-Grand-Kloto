"use client";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useCart } from "./CartProvider";
import { fcfa } from "@/lib/pricing";

export function CartView({ deliveryFee, freeFrom }: { deliveryFee: number; freeFrom: number }) {
  const { lines, subtotal, setQty, remove, ready } = useCart();
  if (!ready) return <p className="muted">Chargement du panier…</p>;
  if (!lines.length) return <div className="panel center"><p>Votre panier est vide.</p><Link href="/menu" className="btn btn-primary">Voir le menu</Link></div>;
  const fee = freeFrom > 0 && subtotal >= freeFrom ? 0 : deliveryFee;
  const groups: [string, typeof lines][] = [["Restaurant Bon Goût", lines.filter((l) => l.section === "restaurant")], ["Production locale", lines.filter((l) => l.section === "huile")]];
  return (
    <div className="cols2">
      <div className="panel">
        {groups.map(([title, ls]) => ls.length > 0 && (
          <section key={title}><h3 style={{ marginTop: ".6rem" }}>{title}</h3>
            {ls.map((l) => {
              const otherOptions = (l.options || []).filter((o) => o.role !== "variant");
              const optionGroups = [...new Set(otherOptions.map((o) => o.groupLabel))];
              const legacyFormats = l.portionFormats || (l.portionFormatName ? [{ id: l.portionFormatId || "legacy", name: l.portionFormatName, price: l.price }] : []);
              return <div className="line" key={l.lineId}>
                {l.image ? <img src={l.image} alt="" /> : <div className="ph">{l.section === "restaurant" ? "🍛" : "🌴"}</div>}
                <div style={{ minWidth: 0, display: "grid", gap: ".38rem" }}>
                  <strong>{l.name}</strong>
                  {l.variantPortionGroups?.length ? <div className="cart-choice-list">
                    {l.variantPortionGroups.map((variant) => <div className="cart-choice" key={variant.variantId}>
                      <strong>{variant.variantLabel}</strong>
                      {variant.formats.length ? variant.formats.map((fmt) => <div className="cart-choice-row" key={fmt.id}><span>{fmt.name}</span><strong>{fcfa(fmt.price)}</strong></div>) : <div className="cart-choice-row"><span>Sans format</span><strong>{fcfa(variant.basePrice)}</strong></div>}
                    </div>)}
                  </div> : legacyFormats.length > 0 ? <div className="cart-choice-list"><strong className="muted" style={{ fontSize: ".78rem" }}>Formats sélectionnés</strong>{legacyFormats.map((fmt) => <div className="cart-choice-row" key={fmt.id}><span>{fmt.name}</span><strong>{fcfa(fmt.price)}</strong></div>)}</div> : null}
                  {!l.variantPortionGroups?.length && l.variantLabel ? <div className="muted" style={{ fontSize: ".82rem" }}>{l.variantLabel}</div> : null}
                  {optionGroups.map((group) => <div className="cart-option-group" key={group}><strong>{group} :</strong> <span>{otherOptions.filter((o) => o.groupLabel === group).map((o) => `${o.label}${o.amount ? ` (${fcfa(o.amount)})` : o.free ? " (Gratuit)" : ""}`).join(", ")}</span></div>)}
                  {l.composedDishComponents?.length ? <div className="muted" style={{ fontSize: ".78rem" }}>{l.composedDishComponents.join(" · ")}</div> : null}
                  <div className="muted" style={{ fontSize: ".8rem", marginTop: ".15rem" }}>Quantité générale : <strong>{l.quantity}</strong></div>
                  <div className="qty" style={{ marginTop: ".15rem" }}><button aria-label="Moins" onClick={() => setQty(l.lineId, l.quantity - 1)}>−</button><span>{l.quantity}</span><button aria-label="Plus" onClick={() => setQty(l.lineId, l.quantity + 1)}>+</button></div>
                </div>
                <div style={{ textAlign: "right" }}><strong>{fcfa(l.price * l.quantity)}</strong><br /><button className="btn btn-sm btn-danger" onClick={() => remove(l.lineId)} aria-label="Retirer"><Trash2 size={14} /></button></div>
              </div>;
            })}</section>
        ))}
      </div>
      <div className="panel">
        <h3>Récapitulatif</h3>
        <div className="total"><span>Sous-total</span><span>{fcfa(subtotal)}</span></div>
        <div className="total"><span>Livraison</span><span>{fee ? fcfa(fee) : "Offerte / à confirmer"}</span></div>
        <div className="total big"><span>Total</span><span>{fcfa(subtotal + fee)}</span></div>
        <p className="muted" style={{ fontSize: ".8rem" }}>Le montant définitif est recalculé par le serveur lors de la validation.</p>
        <Link href="/commande" className="btn btn-primary" style={{ width: "100%" }}>Valider ma commande</Link>
        <Link href="/menu" className="btn btn-ghost" style={{ width: "100%", marginTop: ".6rem", color: "var(--brown)" }}>Continuer mes achats</Link>
      </div>
      <style jsx>{`
        .cart-choice-list{display:grid;gap:.22rem;padding:.4rem .5rem;border:1px solid var(--line);border-radius:9px;background:#fffaf3}
        .cart-choice{display:grid;gap:.12rem;padding:.08rem 0}
        .cart-choice + .cart-choice{border-top:1px solid var(--line);padding-top:.28rem}
        .cart-choice>strong{font-size:.86rem;color:var(--ink)}
        .cart-choice-row{display:flex;justify-content:space-between;gap:.5rem;font-size:.8rem;color:var(--muted)}
        .cart-choice-row strong{white-space:nowrap;color:var(--ink)}
        .cart-option-group{font-size:.79rem;line-height:1.35;color:var(--muted)}
        .cart-option-group strong{color:var(--ink)}
      `}</style>
    </div>
  );
}
