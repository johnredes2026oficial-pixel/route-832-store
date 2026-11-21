import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { LoginPanel } from "@/components/login-panel";

export const Route = createFileRoute("/_app")({
  component: Layout,
});

function Layout() {
  const { user } = useCurrentUserState();
  // Sem usuário, a entrada já aparece no HTML. Esperar a sessão deixava a
  // prévia parada em "Abrindo a loja" quando o pedido demorava.
  if (!user) return <LoginPanel />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
