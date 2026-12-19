/** Modèles USSD configurés dans Vercel. Les deux conventions de noms sont acceptées
 * pour rester compatibles avec les variables déjà créées et celles proposées récemment. */
export function getUssdTemplate(operator: string | undefined): string | null {
  const candidates = operator === "TMoney"
    ? [process.env.TMONEY_USSD_TEMPLATE, process.env.USSD_TMoney_TEMPLATE, process.env.USSD_TMONEY_TEMPLATE, "*145*1*1*1*{amount}*92427368*2#"]
    : operator === "Flooz"
      ? [process.env.FLOOZ_USSD_TEMPLATE, process.env.USSD_Flooz_TEMPLATE, process.env.USSD_FLOOZ_TEMPLATE, "*155*1*1*78098823*78098823*{amount}*2#"]
      : [];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const cleaned = candidate.trim().replace(/^(["'])(.*)\1$/, "$2").replace(/\s+/g, "");
    if (cleaned && /^\*[0-9*{}a-zA-Z]+#$/.test(cleaned) && !/\{(?!amount\}|phone\})/.test(cleaned)) return cleaned;
  }
  return null;
}

export function hasUssdTemplate(operator: string | undefined): boolean {
  return Boolean(getUssdTemplate(operator));
}

/** Construit le code USSD à partir du modèle serveur. Variables disponibles :
 * {amount} = montant entier FCFA ; {phone} = téléphone du client (chiffres uniquement). */
export function buildUssd(operator: string | undefined, amount: number, _reference: string, phone: string): string | null {
  void _reference;
  const tpl = getUssdTemplate(operator);
  if (!tpl) return null;
  const code = tpl.split("{amount}").join(String(Math.round(amount))).split("{phone}").join(phone.replace(/\D/g, ""));
  return /^\*[0-9*]+#$/.test(code) ? code : null;
}
