import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Calculator,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Truck,
  Wallet,
  Warehouse,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { loadSettings } from "@/server/api";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Shield } from "@/components/shield";

const main = [
  { to: "/", label: "Início", icon: LayoutDashboard },
  { to: "/produtos", label: "Produtos", icon: Package },
  { to: "/vendas", label: "Vendas", icon: Receipt },
  { to: "/estoque", label: "Estoque", icon: Warehouse },
] as const;

const more = [
  { to: "/compras", label: "Compras", icon: ShoppingCart },
  { to: "/financeiro", label: "Financeiro", icon: Wallet },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/fornecedores", label: "Fornecedores", icon: Truck },
  { to: "/precificacao", label: "Precificação", icon: Calculator },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

function active(path: string, to: string) {
  if (to === "/") return path === "/";
  return path === to || path.startsWith(`${to}/`);
}

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const settings = useQuery({
    queryKey: ["settings", user?.id],
    queryFn: () => loadSettings({ data: {} }),
    enabled: Boolean(user),
  });
  const [open, setOpen] = useState(false);
  const moreOn = more.some((item) => active(path, item.to));
  const name = settings.data?.name || "ROUTE 832 STORE";

  return (
    <div className="min-h-dvh md:pl-60">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-raised md:flex">
        <div className="flex items-center gap-3 px-4 py-5">
          <Shield className="h-12 w-12 shrink-0" />
          <div>
            <p className="font-display text-2xl leading-none tracking-wide">ROUTE 832</p>
            <p className="text-xs uppercase tracking-widest text-amber">Store</p>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {[...main, ...more].map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm ${active(path, item.to) ? "bg-amber text-ink" : "text-paper"}`}
            >
              <item.icon className="size-4" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="px-4 py-4 text-xs text-metal">{name}</p>
      </aside>

      <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-asphalt/95 px-4 py-3 backdrop-blur md:hidden">
        <Shield className="h-9 w-9" />
        <div className="min-w-0">
          <p className="truncate font-display text-xl leading-none tracking-wide">{name}</p>
          <p className="text-xs text-metal">Verdade em cada escolha</p>
        </div>
      </header>

      <main className="px-4 py-4 pb-28 md:px-8 md:py-6 md:pb-10">{children}</main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-raised md:hidden">
        {main.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${active(path, item.to) ? "text-amber" : "text-metal"}`}
          >
            <item.icon className="size-5" aria-hidden="true" />
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${moreOn ? "text-amber" : "text-metal"}`}
          onClick={() => setOpen(true)}
        >
          <Settings className="size-5" aria-hidden="true" />
          Mais
        </button>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-40 bg-black/70 md:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border border-line bg-raised p-3 pb-6" onClick={(e) => e.stopPropagation()}>
            <p className="px-2 py-2 font-display text-2xl uppercase">Mais</p>
            {more.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center gap-3 rounded-lg px-2 text-paper"
              >
                <item.icon className="size-5 text-amber" aria-hidden="true" />
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
