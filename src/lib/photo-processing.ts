import "server-only";
import sharp from "sharp";
import { PHOTO_LIMITS } from "@shared/schemas";
import { AppError } from "@/lib/errors";

export type ProcessedPhoto = { data: Buffer; thumb: Buffer; mime: "image/webp"; bytes: number; width: number | null; height: number | null };

/**
 * Foto enviada pelo usuário (já reduzida pelo cliente) → WebP ~1600 px e miniatura quadrada ~400 px.
 * Usado pelos carimbos e pela comunidade; os bytes ficam no Neon (trocar por Vercel Blob mexe só em quem grava).
 */
export async function processPhoto(file: File): Promise<ProcessedPhoto> {
  if (!(PHOTO_LIMITS.types as readonly string[]).includes(file.type)) {
    throw new AppError(400, "Envie fotos JPG, PNG ou WebP.");
  }
  if (file.size > PHOTO_LIMITS.maxUploadBytes) {
    throw new AppError(413, "Foto muito grande. Tente outra imagem.");
  }
  try {
    const input = Buffer.from(await file.arrayBuffer());
    // limitInputPixels evita imagens gigantes; rotate() aplica a orientação EXIF e descarta os metadados (GPS)
    const image = sharp(input, { limitInputPixels: 60_000_000 }).rotate();
    const { data, info } = await image
      .clone()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await image.clone().resize({ width: 400, height: 400, fit: "cover" }).webp({ quality: 70 }).toBuffer();
    return { data, thumb, mime: "image/webp", bytes: data.length, width: info.width ?? null, height: info.height ?? null };
  } catch {
    throw new AppError(400, "Não foi possível ler esta imagem.");
  }
}
