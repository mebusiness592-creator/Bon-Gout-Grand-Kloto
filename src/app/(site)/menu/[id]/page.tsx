import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategory, getProduct } from "@/lib/catalog";
import { ProductOrder } from "@/components/ProductOrder";
import { getSettings } from "@/lib/settings";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const p = await getProduct((await params).id);
  return { title: p?.name || "Détail" };
}
export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ai_request?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const p = await getProduct(id);
  if (!p) notFound();
  const settings = p.section === "restaurant" ? await getSettings() : null;
  const catIds = p.categoryIds?.length ? p.categoryIds : p.categoryId ? [p.categoryId] : [];
  const cat = catIds.length ? await getCategory(catIds[0]) : null;
  const root = p.section === "restaurant" ? "/menu" : "/produits";
  const back = cat ? `${root}/${p.section === "restaurant" ? "specialite" : "categorie"}/${cat._id}` : root;
  return (
    <div className="container section">
      <Link href={back} className="muted">← {cat ? cat.name : p.section === "restaurant" ? "Menu" : "Boutique"}</Link>
      <div style={{ marginTop: "1rem" }}><ProductOrder p={p} aiEnabled={Boolean(settings && settings.ai.enabled && settings.ai.customerEnabled)} classicModeEnabled={Boolean(settings?.classicOrderEnabled)} initialAiRequest={typeof query.ai_request === "string" ? query.ai_request.slice(0, 1600) : ""} /></div>
    </div>
  );
}
