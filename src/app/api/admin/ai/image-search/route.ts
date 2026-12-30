import { NextRequest } from "next/server";
import { guard, json } from "@/lib/guard";

export const dynamic = "force-dynamic";
type Candidate = { url: string; thumb: string; title: string; source: string; credit: string; page: string };
const TIMEOUT = 9_000;
const clean = (s: unknown, n = 120) => String(s ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, n);
const https = (u: unknown): string | null => { try { const x = new URL(String(u)); return x.protocol === "https:" ? x.toString() : null; } catch { return null; } };
async function getJson(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "BonGoutGrandKloto/1.0 (restaurant admin)", ...headers }, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json() as Promise<unknown>;
}

/** Pexels : photos libres, clé gratuite PEXELS_API_KEY (200 requêtes/heure). */
async function pexels(q: string): Promise<Candidate[]> {
  const key = process.env.PEXELS_API_KEY; if (!key) throw new Error("clé absente");
  const d = await getJson(`https://api.pexels.com/v1/search?per_page=12&locale=fr-FR&query=${encodeURIComponent(q)}`, { Authorization: key }) as { photos?: { src?: { large?: string; medium?: string }; alt?: string; photographer?: string; url?: string }[] };
  return (d.photos || []).flatMap((p) => { const url = https(p.src?.large), thumb = https(p.src?.medium); return url && thumb ? [{ url, thumb, title: clean(p.alt) || q, source: "Pexels", credit: `Photo : ${clean(p.photographer, 60)} / Pexels`, page: https(p.url) || "" }] : []; });
}
/** Pixabay : images libres, clé gratuite PIXABAY_API_KEY. */
async function pixabay(q: string): Promise<Candidate[]> {
  const key = process.env.PIXABAY_API_KEY; if (!key) throw new Error("clé absente");
  const d = await getJson(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&image_type=photo&per_page=12&safesearch=true&lang=fr&q=${encodeURIComponent(q)}`) as { hits?: { largeImageURL?: string; webformatURL?: string; tags?: string; user?: string; pageURL?: string }[] };
  return (d.hits || []).flatMap((p) => { const url = https(p.largeImageURL), thumb = https(p.webformatURL); return url && thumb ? [{ url, thumb, title: clean(p.tags) || q, source: "Pixabay", credit: `Image : ${clean(p.user, 60)} / Pixabay`, page: https(p.pageURL) || "" }] : []; });
}
/** Wikimedia Commons : aucune clé nécessaire (repli toujours disponible). */
async function commons(q: string): Promise<Candidate[]> {
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=16&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=900`;
  const d = await getJson(u) as { query?: { pages?: Record<string, { title?: string; imageinfo?: { thumburl?: string; url?: string; mime?: string; descriptionurl?: string; extmetadata?: { Artist?: { value?: string }; LicenseShortName?: { value?: string } } }[] }> } };
  return Object.values(d.query?.pages || {}).flatMap((p) => {
    const i = p.imageinfo?.[0]; if (!i || !/^image\/(jpeg|png|webp)$/.test(i.mime || "")) return [];
    const url = https(i.thumburl || i.url); if (!url) return [];
    const lic = clean(i.extmetadata?.LicenseShortName?.value, 30), artist = clean(i.extmetadata?.Artist?.value, 50);
    return [{ url, thumb: url, title: clean(p.title).replace(/^File:/, ""), source: "Wikimedia Commons", credit: [artist, lic, "Wikimedia Commons"].filter(Boolean).join(" · "), page: https(i.descriptionurl) || "" }];
  });
}

export async function GET(req: NextRequest) {
  const g = await guard(req, ["admin", "staff"]);
  if ("error" in g) return g.error;
  const q = clean(req.nextUrl.searchParams.get("q"), 80);
  if (q.length < 2) return json({ error: "Saisissez au moins 2 caractères." }, 400);
  const sources: [string, (q: string) => Promise<Candidate[]>][] = [["Pexels", pexels], ["Pixabay", pixabay], ["Wikimedia Commons", commons]];
  const settled = await Promise.allSettled(sources.map(([, f]) => f(q)));
  const images: Candidate[] = []; const notes: string[] = []; let reachable = 0;
  settled.forEach((r, i) => {
    const name = sources[i][0];
    if (r.status === "fulfilled") { reachable++; images.push(...r.value); return; }
    const m = (r.reason as Error).message;
    if (m === "clé absente") notes.push(`${name} non configuré (variable ${name === "Pexels" ? "PEXELS_API_KEY" : "PIXABAY_API_KEY"} absente).`);
    else if ((r.reason as { status?: number }).status === 429) { reachable++; notes.push(`${name} : limite de requêtes atteinte, résultats partiels.`); }
    else notes.push(`${name} indisponible pour le moment.`);
  });
  if (!reachable) return json({ error: "Aucun service d'images n'a répondu. Vérifiez la connexion du serveur, ou téléversez une photo depuis votre appareil." }, 503);
  const seen = new Set<string>();
  // Mélange équitable des sources pour proposer plusieurs images variées.
  const unique = images.filter((c) => !seen.has(c.url) && seen.add(c.url)).slice(0, 24);
  return json({ images: unique, notes });
}
