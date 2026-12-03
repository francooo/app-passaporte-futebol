"use client";

import { useRef, useState } from "react";
import type { PostPhoto } from "@shared/api-types";
import { cn } from "@/lib/cn";

/** Fotos da publicação: grade de miniaturas e visualização ampliada (diálogo com anterior/próxima). */
export function PhotoGallery({ photos, title }: { photos: PostPhoto[]; title: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  if (!photos.length) return null;

  const open = (i: number) => {
    setIndex(i);
    dialogRef.current?.showModal();
  };
  const step = (delta: number) => setIndex((i) => (i + delta + photos.length) % photos.length);
  const current = photos[index];

  return (
    <>
      <ul className={cn("grid gap-2", photos.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3")}>
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" onClick={() => open(i)} className="block w-full overflow-hidden rounded-xl" aria-label={`Ampliar foto ${i + 1} de ${photos.length}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- foto da comunidade (rota própria, já em WebP) */}
              <img
                src={photos.length === 1 ? p.url : p.thumbUrl}
                alt=""
                className={cn("w-full bg-partida object-cover", photos.length === 1 ? "max-h-[36rem]" : "aspect-square")}
              />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialogRef}
        aria-label={`Fotos de “${title}”`}
        className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-estadio-escuro/90"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        <div className="flex h-dvh w-screen flex-col items-center justify-center gap-3 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- foto ampliada */}
          <img src={current.url} alt={`Foto ${index + 1} de ${photos.length}`} className="max-h-[80dvh] max-w-full rounded-xl object-contain" />
          <div className="flex items-center gap-3">
            {photos.length > 1 && (
              <button type="button" onClick={() => step(-1)} className="min-h-12 rounded-xl bg-marfim px-4 font-display text-lg font-semibold text-estadio">
                ‹ Anterior
              </button>
            )}
            <button type="button" onClick={() => dialogRef.current?.close()} className="min-h-12 rounded-xl bg-ingresso px-5 font-display text-lg font-semibold text-estadio">
              Fechar
            </button>
            {photos.length > 1 && (
              <button type="button" onClick={() => step(1)} className="min-h-12 rounded-xl bg-marfim px-4 font-display text-lg font-semibold text-estadio">
                Próxima ›
              </button>
            )}
          </div>
          {photos.length > 1 && (
            <p className="text-sm text-marfim">
              {index + 1} de {photos.length}
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}
