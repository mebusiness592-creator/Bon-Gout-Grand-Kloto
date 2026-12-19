"use client";
import { useState } from "react";
import { fcfa } from "@/lib/pricing";

type Op = "TMoney" | "Flooz";
export function UssdPay({ id, token, codes, operator, instructions, status, reference, amount }: { id: string; token: string; codes: Record<Op, string | null>; operator: string; instructions: string; status: string; reference: string; amount: number }) {
  const [st, setSt] = useState(status);
  const [err, setErr] = useState("");
  const op: Op = operator === "Flooz" ? "Flooz" : "TMoney";
  const code = codes[op];
  async function declare() {
    setErr("");
    const r = await fetch(`/api/orders/${id}/declare`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, operator: op }) });
    if (r.ok) setSt("awaiting_verification"); else setErr((await r.json().catch(() => ({}))).error || "Action impossible.");
  }
  return (
    <div className="panel" style={{ marginTop: "1rem" }}>
      <h3>Paiement mobile money</h3>
      <p>{instructions}</p>
      <p>Montant à payer : <strong>{fcfa(amount)}</strong> <span className="muted">(calculé automatiquement, livraison comprise)</span><br />Numéro de commande : <strong>{reference}</strong></p>
      {st === "pending" && <>
        <p>Opérateur choisi : <strong>{op}</strong></p>
        {!code && <div className="err">Le code {op} n&apos;est pas configuré. Contactez le restaurant.</div>}
        {err && <div className="err">{err}</div>}
        <p style={{ marginTop: "1rem" }}>Après avoir validé le paiement sur votre téléphone, revenez ici.</p>
        <button className="btn btn-primary" style={{ marginTop: ".3rem" }} onClick={declare}>✅ Confirmer que j&apos;ai payé</button>
      </>}
      {st !== "pending" && <div className="okmsg">Merci ! Votre paiement est <strong>en attente de vérification</strong> : il sera validé après contrôle par notre équipe.</div>}
    </div>
  );
}
