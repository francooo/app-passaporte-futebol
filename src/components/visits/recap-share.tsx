"use client";

import { useState } from "react";
import { KitIcon } from "@/components/ui/kit-icon";

/** Botões "Baixar imagem" e "Copiar link" do card da retrospectiva. */
export function RecapShare({ imagePath, year }: { imagePath: string; year: number }) {
  const [copied, setCopied] = useState<"ok" | "erro" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(imagePath, window.location.origin).toString());
      setCopied("ok");
    } catch {
      setCopied("erro");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={imagePath}
        download={`retrospectiva-${year}.png`}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-ingresso px-5 font-display text-xl font-semibold text-estadio shadow-[0_2px_0_var(--color-ingresso-escuro)] hover:bg-ingresso-escuro"
      >
        <KitIcon name="share" size={22} /> Baixar imagem
      </a>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-estadio bg-white/60 px-5 font-display text-xl font-semibold text-estadio hover:bg-estadio hover:text-marfim"
      >
        Copiar link
      </button>
      <span role="status" className="text-sm text-suave">
        {copied === "ok" ? "Link copiado." : copied === "erro" ? "Não foi possível copiar. Use o botão Baixar imagem." : ""}
      </span>
    </div>
  );
}
