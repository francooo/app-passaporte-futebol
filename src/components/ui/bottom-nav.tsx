"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { KitIcon } from "./kit-icon";
import { isActive, navItems } from "./nav-items";

/** Barra persistente Home → Mapa → Passaporte → Comunidade → Estatísticas → Perfil (mobile e tablet). */
export function BottomNav() {
  return <BottomNavView pathname={usePathname()} />;
}

/** Versão sem leitura da URL (fallback de <Suspense> em rotas dinâmicas): nenhuma aba destacada. */
export function BottomNavView({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#E5DFAF] bg-[#FFFEF8] pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_9px_#123A3210] lg:hidden"
    >
      <ul className="mx-auto grid max-w-2xl grid-cols-6">
        {navItems.map((item) => {
          const active = pathname != null && isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 text-[0.6rem] font-bold tracking-tight min-[400px]:text-[0.7rem] min-[400px]:tracking-normal sm:text-xs",
                  active ? "text-estadio" : "text-suave",
                )}
              >
                <KitIcon name={item.icon} size={26} className={active ? "" : "opacity-80"} />
                <span className="max-w-full truncate">{item.label}</span>
                {active && <span className="absolute bottom-1 h-1 w-9 rounded-full bg-ingresso" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
