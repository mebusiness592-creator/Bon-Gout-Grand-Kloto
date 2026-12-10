import { DELIVERY_STATUS, ORDER_STATUS, PAYMENT_STATUS } from "./labels";

type OrderItemName = { name?: string };

export function maskedOrderReference(reference: string): string {
  const prefix = reference.startsWith("BG-") ? "BG-" : "";
  const suffix = reference.slice(-3);
  return `${prefix}•••••${suffix}`;
}

export function orderItemsLabel(items: OrderItemName[] = []): string {
  const names = [...new Set(items.map((item) => String(item.name || "Plat").trim()).filter(Boolean))];
  if (!names.length) return "votre commande";
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} et ${names.length - 3} autre(s) plat(s)`;
}

export function orderStatusMessage(field: "status" | "paymentStatus" | "deliveryStatus", value: string): string {
  const messages: Record<string, Record<string, string>> = {
    status: {
      pending: "Votre commande a bien été reçue.",
      confirmed: "Le restaurant a confirmé votre commande.",
      preparing: "Votre plat est en cours de préparation avec soin.",
      delivering: "Votre commande est en route vers vous.",
      delivered: "Votre commande a été livrée. Bon appétit et merci de votre confiance !",
      cancelled: "Votre commande a été annulée. Contactez le restaurant si vous souhaitez des précisions.",
    },
    paymentStatus: {
      pending: "Votre paiement est en attente.",
      awaiting_verification: "Votre paiement a été signalé et attend la vérification du restaurant.",
      paid: "Votre paiement a été confirmé. Merci !",
      failed: "Le paiement n'a pas abouti. Veuillez contacter le restaurant pour obtenir de l'aide.",
      cancelled: "Le paiement a été annulé.",
      cod: "Le règlement est prévu à la livraison.",
      unpaid: "Le paiement reste à effectuer.",
    },
    deliveryStatus: {
      to_prepare: "La préparation de votre livraison va commencer.",
      ready: "Votre commande est prête.",
      awaiting_delivery: "Votre commande attend sa prise en charge pour la livraison.",
      in_delivery: "Votre commande est en cours de livraison.",
      delivered: "Votre commande vient d'être livrée. Merci et bon appétit !",
      failed: "La livraison rencontre une difficulté. Notre équipe va vous contacter.",
    },
  };
  const fallback = field === "status" ? ORDER_STATUS[value] : field === "paymentStatus" ? PAYMENT_STATUS[value] : DELIVERY_STATUS[value];
  return messages[field][value] || `Mise à jour : ${fallback || value}.`;
}
