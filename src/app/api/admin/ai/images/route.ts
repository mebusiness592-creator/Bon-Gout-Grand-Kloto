import { NextRequest } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { guard, json } from "@/lib/guard";
import { cloudinaryConfigured } from "@/lib/cloudinary";
import { z } from "zod";

const schema = z.object({ url: z.string().url().max(2048) });

export async function POST(req: NextRequest) {
  const g = await guard(req, ["admin", "staff"]);
  if ("error" in g) return g.error;
  if (!cloudinaryConfigured()) return json({ error: "Cloudinary n'est pas configuré." }, 500);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Adresse d'image invalide." }, 400);
  let url: URL;
  try { url = new URL(parsed.data.url); } catch { return json({ error: "Adresse d'image invalide." }, 400); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host === "127.0.0.1" || host === "0.0.0.0" || host === "::1" ||
      /^(?:10|127|169\.254|192\.168)\./.test(host) || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host)) {
    return json({ error: "Seules les images publiques accessibles en HTTPS peuvent être importées." }, 400);
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  try {
    const result = await cloudinary.uploader.upload(url.toString(), {
      folder: "bon-gout-grand-kloto",
      resource_type: "image",
      transformation: [{ quality: "auto:good", fetch_format: "auto" }],
    });
    if (!result.secure_url) return json({ error: "Cloudinary n'a pas confirmé l'importation." }, 502);
    return json({ ok: true, url: result.secure_url });
  } catch {
    return json({ error: "Impossible d'importer cette image. Choisissez une autre image publique ou téléversez un fichier depuis votre appareil." }, 502);
  }
}
