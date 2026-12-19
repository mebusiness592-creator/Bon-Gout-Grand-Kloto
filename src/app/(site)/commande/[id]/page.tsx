import Link from "next/link";
import { getDb, oid, plain } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { buildUssd } from "@/lib/ussd";
import { fcfa, fdate } from "@/lib/pricing";
import { DELIVERY_STATUS, ORDER_STATUS, PAYMENT_STATUS } from "@/lib/labels";
import type { Order } from "@/lib/types";
import { StatusBadge } from "@/components/StatusBadge";
import { UssdPay } from "@/components/UssdPay";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ma commande" };

export default async function Confirmation({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  const _id = oid(id);
  const [user, s] = await Promise.all([getCurrentUser(), getSettings()]);
  const doc = _id ? await (await getDb()).collection("orders").findOne({ _id }) : null;
  const allowed = doc && ((t && t === doc.accessToken) || (user && (doc.userId === user.id || user.role !== "customer")));
  if (!doc || !allowed) {
    return <div className="container section"><h1>Commande introuvable</h1><p className="muted">Le lien est invalide ou vous n&apos;avez pas accès à cette commande.</p><Link href="/" className="btn btn-primary">Retour à l&apos;accueil</Link></div>;
  }
  const o: Order = plain(doc);
  const codes = { TMoney: buildUssd("TMoney", o.total, o.reference, o.phone), Flooz: buildUssd("Flooz", o.total, o.reference, o.phone) };
  return (
    <div className="container section" style={{ maxWidth: 820 }}>
      <span className="badge ok">Commande enregistrée</span>
      <h1>Merci {o.customerName.split(" ")[0]} !</h1>
      <p>Numéro de commande : <strong>{o.reference}</strong> · {fdate(o.createdAt)}</p>
      <div className="panel">
        <p><StatusBadge kind="order" value={o.status} withKind /><StatusBadge kind="payment" value={o.paymentStatus} withKind /><StatusBadge kind="delivery" value={o.deliveryStatus} withKind /></p>
        {o.items.map((i, k) => <div className="oline" key={k}>
          {i.image ? <img src={i.image} alt="" /> : <div className="ph">🍽️</div>}
          <span><strong>{i.quantity} × {i.name}</strong>
            {i.variantDetails?.length ? <div style={{ display: "grid", gap: ".25rem", marginTop: ".35rem" }}>{i.variantDetails.map((v) => <div key={v.variantId} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: ".35rem .5rem", background: "#fffdf8" }}><div style={{ display: "flex", justifyContent: "space-between", gap: ".5rem" }}><strong>{v.variantLabel}</strong>{v.basePrice > 0 ? <strong>{fcfa(v.basePrice)}</strong> : null}</div>{v.portionFormats.map((f) => <div key={f.id} style={{ display: "flex", justifyContent: "space-between", gap: ".5rem", fontSize: ".8rem", color: "var(--muted)" }}><span>Format : {f.name}</span><strong>{fcfa(f.price)}</strong></div>)}</div>)}</div> : i.variantLabel ? <small className="muted" style={{ display: "block" }}>{i.variantLabel}</small> : null}
            {!i.variantDetails?.length && i.portionFormats?.map((f) => <small className="muted" key={f.id} style={{ display: "block" }}>{f.name} : {fcfa(f.price)}</small>)}
            {(i.options || []).some((option) => option.role === "sauce") && <div style={{ display: "grid", gap: ".25rem", marginTop: ".35rem" }}><strong style={{ fontSize: ".78rem" }}>Sauces choisies</strong>{(i.options || []).filter((option) => option.role === "sauce").map((option) => <div key={option.itemId} style={{ display: "flex", justifyContent: "space-between", gap: ".5rem", border: "1px solid var(--line)", borderRadius: 8, padding: ".3rem .5rem", fontSize: ".8rem" }}><span>{option.label}</span><strong>{option.amount ? fcfa(option.amount * Math.max(1, i.portionFormats?.length || i.variantDetails?.reduce((sum, variant) => sum + variant.portionFormats.length, 0) || 1)) : option.free ? "Gratuit" : "Inclus"}</strong></div>)}</div>}
            {(i.options || []).filter((option) => option.role !== "variant" && option.role !== "sauce").length > 0 && <small className="muted" style={{ display: "block" }}>Autres choix : {(i.options || []).filter((option) => option.role !== "variant" && option.role !== "sauce").map((option) => option.label).join(", ")}</small>}
            {i.composedDish?.components?.length ? <small className="muted" style={{ display: "block" }}>{i.composedDish.components.join(" · ")}</small> : null}
            <small className="muted" style={{ display: "block" }}>Quantité générale : {i.quantity}</small>
          </span><strong>{fcfa(i.quantity * i.unitPrice)}</strong>
        </div>)}
        {typeof o.deliveryFee === "number" && <div className="total"><span>Livraison</span><span>{fcfa(o.deliveryFee)}</span></div>}
        <div className="total big"><span>Total</span><span>{fcfa(o.total)}</span></div>
        <p className="muted">Livraison : {o.address || o.city ? [o.address, o.city].filter(Boolean).join(", ") : "Adresse non renseignée"}{o.location ? " (position GPS enregistrée)" : ""}</p>
      </div>
      {o.paymentMethod === "ussd" && ["pending", "awaiting_verification"].includes(o.paymentStatus) && <UssdPay id={o._id} token={t || ""} codes={codes} operator={o.operator || "TMoney"} instructions={s.paymentInstructions} status={o.paymentStatus} reference={o.reference} amount={o.total} />}
      {o.paymentMethod === "delivery" && <p className="muted">Vous paierez à la réception de votre commande.</p>}
      <p style={{ marginTop: "1.5rem", display: "flex", gap: ".6rem", flexWrap: "wrap" }}><Link href="/menu" className="btn btn-primary">Continuer mes achats</Link>{user && <Link href="/mon-compte" className="btn btn-ghost" style={{ color: "var(--brown)" }}>Mes commandes</Link>}</p>
    </div>
  );
}
