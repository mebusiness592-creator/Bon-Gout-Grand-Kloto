import { v2 as cloudinary } from "cloudinary";

export function cloudinaryConfigured() {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}
export function signUpload(kind: "image" | "video", folderName = "bon-gout-grand-kloto") {
  const timestamp = Math.round(Date.now() / 1000);
  const folder = folderName;
  const allowed_formats = kind === "video" ? "mp4,webm,mov" : "jpg,jpeg,png,webp";
  // Compression vidéo à qualité élevée, appliquée par Cloudinary pendant l'ingestion.
  const transformation = kind === "video" ? "q_auto:best" : undefined;
  const params = { timestamp, folder, allowed_formats, ...(transformation ? { transformation } : {}) };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET as string);
  return { cloudName: process.env.CLOUDINARY_CLOUD_NAME as string, apiKey: process.env.CLOUDINARY_API_KEY as string, timestamp, folder, allowed_formats, ...(transformation ? { transformation } : {}), signature };
}
