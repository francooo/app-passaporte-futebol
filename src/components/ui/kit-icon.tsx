import Image from "next/image";

/** Ícones SVG do kit v05 (public/icons). */
export type KitIconName =
  | "arena"
  | "arrow-right"
  | "back"
  | "bandeira-argentina"
  | "basketball"
  | "calendar"
  | "camera-ai"
  | "comment"
  | "community"
  | "crest-stamp"
  | "email"
  | "eye"
  | "flag"
  | "football"
  | "football-postmark"
  | "futsal"
  | "globe"
  | "heart"
  | "heart-filled"
  | "home"
  | "lightbulb"
  | "location-pin"
  | "lock"
  | "map"
  | "megaphone"
  | "menu"
  | "passport"
  | "plane"
  | "plus"
  | "profile"
  | "question"
  | "search"
  | "send"
  | "share"
  | "stadium"
  | "stamp-partida"
  | "stamp-visita"
  | "stats"
  | "trash"
  | "trophy"
  | "volleyball";

type Props = {
  name: KitIconName;
  size?: number;
  className?: string;
  /** Texto alternativo; omitido = decorativo. */
  label?: string;
};

export function KitIcon({ name, size = 24, className, label }: Props) {
  return (
    <Image
      src={`/icons/${name}.svg`}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      className={className}
      unoptimized
    />
  );
}
