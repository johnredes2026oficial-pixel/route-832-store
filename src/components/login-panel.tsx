import { Navigate, useRouter } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Button, Field, control } from "@/components/kit";
import { Shield } from "@/components/shield";

export function LoginPanel() {
  const { user } = useCurrentUserState();
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const result =
      mode === "up"
        ? await authClient.signUp.email({ email, password, name, callbackURL: "/" })
        : await authClient.signIn.email({ email, password, callbackURL: "/" });
    setBusy(false);
    if (result.error) {
      setError(result.error.message || "Não foi possível entrar");
      return;
    }
    await router.invalidate();
    await router.navigate({ to: "/" });
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Shield className="h-16 w-16" />
      <p className="mt-4 font-display text-5xl leading-none tracking-wide">ROUTE 832</p>
      <p className="mt-1 text-amber">Verdade em cada escolha.</p>
      <p className="mt-3 text-sm text-metal">Estoque, compras, vendas e lucro da sua loja. Cada conta vê só os próprios dados.</p>
      <form onSubmit={submit} className="mt-6 space-y-3">
        {mode === "up" ? (
          <Field label="Seu nome">
            <input className={control} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
          </Field>
        ) : null}
        <Field label="E-mail">
          <input className={control} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </Field>
        <Field label="Senha">
          <input className={control} type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === "up" ? "new-password" : "current-password"} />
        </Field>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Aguarde…" : mode === "up" ? "Criar conta" : "Entrar"}
        </Button>
        <button type="button" className="min-h-11 text-sm text-metal underline" onClick={() => setMode(mode === "up" ? "in" : "up")}>
          {mode === "up" ? "Já tenho conta" : "Criar uma conta com e-mail"}
        </button>
      </form>
      <div className="mt-6 space-y-2">
        {GROK_PROVIDERS.map((p) => (
          <button
            key={p.providerId}
            type="button"
            className="min-h-11 w-full rounded-lg border border-line text-sm"
            onClick={() => void signIn(p.providerId, { callbackURL: "/" })}
          >
            Continuar com {p.label}
          </button>
        ))}
      </div>
    </main>
  );
}
