"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import type { PostKind, PostPhoto, Sport, StadiumSummary, VisitPhoto } from "@shared/api-types";
import { POST_KIND_INFO, POST_KINDS, POST_LIMITS } from "@shared/community";
import { PHOTO_LIMITS } from "@shared/schemas";
import { SPORT_INFO, SPORTS } from "@shared/sports";
import { place, StadiumThumb } from "@/components/catalog/stadium-bits";
import { Button } from "@/components/ui/button";
import { KitIcon } from "@/components/ui/kit-icon";
import { api, ApiFailure, shrinkPhoto } from "@/lib/client-api";
import { cn } from "@/lib/cn";

export type FormStadium = Pick<StadiumSummary, "id" | "name" | "city" | "state" | "country" | "thumbUrl" | "sports">;

type Props = {
  mode: "create" | "edit";
  postId?: string;
  initial: { kind: PostKind; title: string; body: string; sport: Sport | null; stadium: FormStadium | null };
  /** "Compartilhar na comunidade": carimbo de origem e as fotos dele (escolhidas por padrão). */
  visit?: { id: string; photos: VisitPhoto[] } | null;
  /** Edição: fotos que a publicação já tem. */
  existingPhotos?: PostPhoto[];
};

type Errors = Partial<Record<"kind" | "title" | "body" | "stadiumId" | "form", string>>;

export function PostForm({ mode, postId, initial, visit, existingPhotos = [] }: Props) {
  const router = useRouter();
  const [kind, setKind] = useState<PostKind>(initial.kind);
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [sport, setSport] = useState<Sport | null>(initial.sport);
  const [stadium, setStadium] = useState<FormStadium | null>(initial.stadium);
  const [existing, setExisting] = useState(existingPhotos);
  const [stampPhotos, setStampPhotos] = useState<string[]>(visit?.photos.slice(0, POST_LIMITS.maxPhotos).map((p) => p.id) ?? []);
  const [files, setFiles] = useState<Array<{ file: File; preview: string }>>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const bodyId = useId();

  const used = existing.length + stampPhotos.length + files.length;
  const free = POST_LIMITS.maxPhotos - used;

  function chooseStadium(s: FormStadium | null) {
    setStadium(s);
    // Local de um esporte só: já marca o esporte
    if (s && s.sports.length === 1) setSport(s.sports[0]);
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const images = [...list].filter((f) => (PHOTO_LIMITS.types as readonly string[]).includes(f.type) || f.type.startsWith("image/"));
    const taken = images.slice(0, Math.max(0, free));
    setErrors((e) => ({ ...e, form: images.length > taken.length ? `Cada publicação aceita até ${POST_LIMITS.maxPhotos} fotos.` : undefined }));
    setFiles((current) => [...current, ...taken.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
    if (inputRef.current) inputRef.current.value = "";
  }

  function removeFile(i: number) {
    URL.revokeObjectURL(files[i].preview);
    setFiles((current) => current.filter((_, j) => j !== i));
  }

  async function removeExisting(photo: PostPhoto) {
    if (!window.confirm("Remover esta foto da publicação?")) return;
    try {
      await api(`/api/community/photos/${photo.id}`, { method: "DELETE" });
      setExisting((list) => list.filter((p) => p.id !== photo.id));
    } catch (e) {
      setErrors((x) => ({ ...x, form: (e as Error).message }));
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Errors = {};
    if (title.trim().length < POST_LIMITS.titleMin) local.title = `O título precisa de pelo menos ${POST_LIMITS.titleMin} letras.`;
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setErrors({});
    setStatus({ busy: true, message: mode === "create" ? "Publicando…" : "Salvando…" });
    const payload = { kind, title: title.trim(), body: body.trim() || null, sport, stadiumId: stadium?.id ?? null };
    let id = postId ?? "";
    try {
      if (mode === "create") {
        id = (await api<{ id: string }>("/api/community/posts", { method: "POST", json: { ...payload, visitId: visit?.id ?? null } })).id;
      } else {
        await api(`/api/community/posts/${id}`, { method: "PATCH", json: payload });
      }
    } catch (error) {
      const fields = error instanceof ApiFailure ? error.fields : {};
      setErrors({
        title: fields.title?.[0],
        body: fields.body?.[0],
        kind: fields.kind?.[0],
        stadiumId: fields.stadiumId?.[0],
        form: (error as Error).message,
      });
      setStatus({ busy: false, message: null });
      return;
    }

    // A publicação já existe: falha nas fotos não impede de abrir (dá para tentar de novo na edição)
    let failed = 0;
    if (visit && stampPhotos.length && mode === "create") {
      setStatus({ busy: true, message: "Levando as fotos do carimbo…" });
      await api(`/api/community/posts/${id}/photos/from-visit`, { method: "POST", json: { photoIds: stampPhotos } }).catch(() => failed++);
    }
    for (const [i, f] of files.entries()) {
      setStatus({ busy: true, message: `Enviando foto ${i + 1} de ${files.length}…` });
      try {
        const form = new FormData();
        form.append("foto", await shrinkPhoto(f.file));
        await api(`/api/community/posts/${id}/photos`, { method: "POST", body: form });
      } catch {
        failed++;
      }
    }
    files.forEach((f) => URL.revokeObjectURL(f.preview));
    router.push(`/app/comunidade/${id}${failed ? "?fotos=falhou" : ""}`);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <fieldset>
        <legend className="mb-2 font-display text-xl font-semibold text-estadio">O que você quer compartilhar?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {POST_KINDS.map((k) => {
            const active = kind === k;
            return (
              <label
                key={k}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 font-display text-lg font-semibold text-estadio transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-estadio",
                  active ? "border-estadio bg-ingresso" : "border-estadio/20 bg-white hover:bg-partida/50",
                )}
              >
                <input type="radio" name="tipo" value={k} checked={active} onChange={() => setKind(k)} className="sr-only" />
                <KitIcon name={POST_KIND_INFO[k].icon} size={24} />
                {POST_KIND_INFO[k].label}
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-sm text-suave">{POST_KIND_INFO[kind].hint}</p>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor={titleId} className="font-display text-xl font-semibold text-estadio">
          Título
        </label>
        <input
          id={titleId}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={POST_LIMITS.titleMax}
          placeholder={POST_KIND_INFO[kind].titleExample}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${titleId}-erro` : undefined}
          className={cn(
            "min-h-12 rounded-xl border bg-white px-3 text-lg text-tinta outline-none placeholder:text-suave focus:border-estadio focus:ring-2 focus:ring-estadio/30",
            errors.title ? "border-erro" : "border-linha",
          )}
        />
        {errors.title && (
          <p id={`${titleId}-erro`} role="alert" className="text-sm text-erro">
            {errors.title}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={bodyId} className="font-display text-xl font-semibold text-estadio">
          Texto <span className="text-base font-normal text-suave">(opcional)</span>
        </label>
        <textarea
          id={bodyId}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={POST_LIMITS.bodyMax}
          rows={6}
          placeholder="Conte os detalhes: horário, portão, transporte, preço…"
          className="rounded-xl border border-linha bg-white p-3 text-tinta outline-none placeholder:text-suave focus:border-estadio focus:ring-2 focus:ring-estadio/30"
        />
        <p className="text-right text-xs text-suave">
          {body.length}/{POST_LIMITS.bodyMax}
        </p>
        {errors.body && <p className="text-sm text-erro">{errors.body}</p>}
      </div>

      <section aria-labelledby="local-titulo" className="flex flex-col gap-2">
        <h2 id="local-titulo" className="font-display text-xl font-semibold text-estadio">
          Local <span className="text-base font-normal text-suave">(opcional)</span>
        </h2>
        <VenuePicker value={stadium} onChange={chooseStadium} />
        {errors.stadiumId && <p className="text-sm text-erro">{errors.stadiumId}</p>}
      </section>

      <fieldset>
        <legend className="mb-2 font-display text-xl font-semibold text-estadio">
          Esporte <span className="text-base font-normal text-suave">(opcional)</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {[null, ...SPORTS].map((s) => {
            const active = sport === s;
            return (
              <label
                key={s ?? "nenhum"}
                className={cn(
                  "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-display text-lg text-estadio has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-estadio",
                  active ? "border-ingresso bg-ingresso font-semibold" : "border-estadio/30 bg-white hover:bg-partida/50",
                )}
              >
                <input type="radio" name="esporte" checked={active} onChange={() => setSport(s)} className="sr-only" />
                {s && <KitIcon name={SPORT_INFO[s].icon} size={20} />}
                {s ? SPORT_INFO[s].label : "Nenhum"}
              </label>
            );
          })}
        </div>
      </fieldset>

      <section aria-labelledby="fotos-titulo" className="flex flex-col gap-3">
        <h2 id="fotos-titulo" className="font-display text-xl font-semibold text-estadio">
          Fotos <span className="text-base font-normal text-suave">(até {POST_LIMITS.maxPhotos})</span>
        </h2>

        {visit && visit.photos.length > 0 && mode === "create" && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-suave">Fotos do carimbo: toque para escolher quais levar.</p>
            <ul className="flex flex-wrap gap-2">
              {visit.photos.map((p, i) => {
                const chosen = stampPhotos.includes(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      aria-label={`Foto ${i + 1} do carimbo`}
                      disabled={!chosen && free <= 0}
                      onClick={() => setStampPhotos((list) => (chosen ? list.filter((x) => x !== p.id) : [...list, p.id]))}
                      className={cn(
                        "relative block size-20 overflow-hidden rounded-lg border-4 disabled:opacity-40",
                        chosen ? "border-ingresso" : "border-transparent opacity-60",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- foto privada do carimbo (cookie) */}
                      <img src={p.thumbUrl} alt="" className="size-full object-cover" />
                      {chosen && <span className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-ingresso text-sm font-bold text-estadio">✓</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={free <= 0 || status.busy}
            className="inline-flex min-h-12 items-center gap-3 rounded-xl border-2 border-dashed border-estadio/40 bg-white px-4 font-display text-lg font-semibold text-estadio hover:bg-partida/50 disabled:opacity-50"
          >
            <KitIcon name="camera-ai" size={26} />
            Adicionar fotos
          </button>
          <input ref={inputRef} type="file" accept={PHOTO_LIMITS.types.join(",")} multiple hidden onChange={(e) => addFiles(e.target.files)} />
          {(existing.length > 0 || files.length > 0) && (
            <ul className="flex flex-wrap gap-2">
              {existing.map((p, i) => (
                <li key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- foto já publicada */}
                  <img src={p.thumbUrl} alt={`Foto ${i + 1}`} className="size-20 rounded-lg object-cover" />
                  <RemoveButton label={`Remover foto ${i + 1}`} onClick={() => removeExisting(p)} disabled={status.busy} />
                </li>
              ))}
              {files.map((f, i) => (
                <li key={f.preview} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
                  <img src={f.preview} alt={`Nova foto ${i + 1}`} className="size-20 rounded-lg object-cover" />
                  <RemoveButton label={`Remover nova foto ${i + 1}`} onClick={() => removeFile(i)} disabled={status.busy} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-sm text-suave">As fotos ficam públicas para quem usa o app. A localização (GPS) delas é removida no envio.</p>
      </section>

      <div aria-live="polite">
        {errors.form && <p className="mb-3 rounded-xl border border-erro/40 bg-white p-3 text-erro">{errors.form}</p>}
        {status.busy && status.message && <p className="mb-3 text-suave">{status.message}</p>}
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button type="button" variant="secundario" onClick={() => router.back()} disabled={status.busy}>
          Cancelar
        </Button>
        <Button type="submit" disabled={status.busy} className="sm:min-w-64" icon={<KitIcon name={mode === "create" ? "send" : "stamp-visita"} size={24} />}>
          {status.busy ? "Aguarde…" : mode === "create" ? "Publicar" : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}

function RemoveButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full border border-linha bg-white shadow"
    >
      <span aria-hidden className="text-lg leading-none text-estadio">
        ×
      </span>
    </button>
  );
}

/** Busca de local do catálogo (só aprovados: cadastros em análise são privados de quem cadastrou). */
function VenuePicker({ value, onChange }: { value: FormStadium | null; onChange: (s: FormStadium | null) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StadiumSummary[] | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });

  async function search() {
    const q = query.trim();
    if (q.length < 2) {
      setState({ loading: false, error: "Digite ao menos 2 letras do local ou da cidade." });
      return;
    }
    setState({ loading: true, error: null });
    try {
      const list = await api<StadiumSummary[]>(`/api/catalog/stadiums/search?q=${encodeURIComponent(q)}`);
      setResults(list.filter((s) => !s.pending));
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: (e as Error).message });
    }
  }

  if (value) {
    return (
      <div className="papel grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-2xl border border-linha p-3">
        <StadiumThumb url={value.thumbUrl} className="size-14 rounded-full" sizes="56px" />
        <div className="min-w-0">
          <p className="titulo-display truncate text-xl text-estadio">{value.name}</p>
          <p className="truncate text-sm text-suave">
            {place(value)} · {value.country}
          </p>
        </div>
        <button type="button" onClick={() => onChange(null)} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-estadio underline underline-offset-4">
          Trocar
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <label className="flex min-h-12 flex-1 items-center gap-3 rounded-xl border border-linha bg-white px-3 focus-within:border-estadio focus-within:ring-2 focus-within:ring-estadio/30">
          <KitIcon name="search" size={22} />
          <span className="sr-only">Nome do local ou cidade</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
            placeholder="Ex.: Beira-Rio, Maracanãzinho, Madri…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2 text-base text-tinta outline-none placeholder:text-suave"
          />
        </label>
        <button
          type="button"
          onClick={search}
          disabled={state.loading}
          className="min-h-12 shrink-0 rounded-xl bg-estadio px-4 font-display text-lg font-semibold text-marfim hover:bg-estadio-claro disabled:opacity-60"
        >
          {state.loading ? "…" : "Buscar"}
        </button>
      </div>
      {state.error && <p className="text-sm text-erro">{state.error}</p>}
      {results && (
        <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {results.length ? (
            results.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onChange(s)}
                  className="grid w-full grid-cols-[auto_1fr] items-center gap-3 rounded-xl border border-linha bg-white p-2 text-left hover:bg-partida/40"
                >
                  <StadiumThumb url={s.thumbUrl} className="size-12 rounded-full" sizes="48px" />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-lg font-semibold text-estadio">{s.name}</span>
                    <span className="block truncate text-sm text-suave">
                      {place(s)} · {s.country}
                    </span>
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="text-sm text-suave">Nenhum local encontrado. Tente outro nome ou a cidade.</li>
          )}
        </ul>
      )}
    </div>
  );
}
