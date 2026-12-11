import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogCountry, CountryMap, StadiumDetail, StadiumPage } from "@shared/api-types";
import type { Sport } from "@shared/sports";
import { api, ApiRequestError } from "./api";

/** Catálogo de estádios (API pública do web: src/app/api/catalog/*). */
export const catalogApi = {
  /** Com esporte: só os países com locais daquele esporte (filtro do mapa). */
  countries: (sport?: Sport) => api<CatalogCountry[]>(`/api/catalog/countries${sport ? `?esporte=${sport}` : ""}`),
  stadiums: (country: string, { q, page = 0, sport }: { q?: string; page?: number; sport?: Sport } = {}) =>
    api<StadiumPage>(
      `/api/catalog/stadiums?${new URLSearchParams({ country, page: String(page), ...(q ? { q } : {}), ...(sport ? { esporte: sport } : {}) })}`,
    ),
  stadium: (id: string) => api<StadiumDetail>(`/api/catalog/stadiums/${encodeURIComponent(id)}`),
  /** Mapa do país: contorno, pinos da 1ª divisão e demais estádios. */
  countryMap: (iso3: string) => api<CountryMap>(`/api/catalog/countries/${encodeURIComponent(iso3)}/map`),
};

type State<T> = { data: T | null; error: string | null; loading: boolean };

/** Carrega dados ao montar e quando as dependências mudam; `reload` tenta de novo após erro. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    load().then(
      (data) => active && setState({ data, error: null, loading: false }),
      (error) =>
        active &&
        setState({
          data: null,
          error: error instanceof ApiRequestError ? error.message : "Não foi possível carregar.",
          loading: false,
        }),
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  return { ...state, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Recarrega quando a tela volta ao foco (ex.: depois de criar ou excluir um carimbo), sem repetir a carga inicial. */
export function useReloadOnFocus(reload: () => void) {
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      reload();
    }, [reload]),
  );
}
