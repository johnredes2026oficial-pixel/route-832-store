import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { centsToInput, formatBRL, parseBRLToCents } from "@/lib/commerce/money";

export function errMsg(e: unknown) {
  const message = e instanceof Error ? e.message : "Não foi possível concluir";
  if (message === "Unauthorized") return "Entre na sua conta para continuar";
  return message;
}

export function useSave() {
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  async function save(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      const result = await fn();
      await qc.invalidateQueries();
      if (ok) toast.success(ok);
      return result;
    } catch (e) {
      toast.error(errMsg(e));
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, save };
}

export function QueryState({
  loading,
  error,
  empty,
  children,
}: {
  loading: boolean;
  error: unknown;
  empty?: boolean;
  children: ReactNode;
}) {
  if (loading) return <p className="py-8 text-center text-metal">Carregando…</p>;
  if (error) return <p className="py-8 text-center text-danger">{errMsg(error)}</p>;
  if (empty) return null;
  return children;
}

export function Button({
  children,
  tone = "amber",
  type = "button",
  disabled,
  onClick,
  className = "",
}: {
  children: ReactNode;
  tone?: "amber" | "ghost" | "danger";
  type?: "button" | "submit";
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const tones = {
    amber: "bg-amber text-ink",
    ghost: "border border-line bg-asphalt text-paper",
    danger: "border border-danger text-danger",
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-50 ${tones[tone]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-metal">{label}</span>
      {children}
    </label>
  );
}

export const control = "w-full min-h-11 rounded-lg border border-line bg-asphalt px-3 text-paper";

export function MoneyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (cents: number) => void;
}) {
  const [text, setText] = useState(value ? centsToInput(value) : "");
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(value ? centsToInput(value) : "");
  }, [value, focused]);
  return (
    <Field label={label}>
      <input
        inputMode="decimal"
        className={control}
        value={text}
        placeholder="0,00"
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          setText(e.target.value);
          const cents = parseBRLToCents(e.target.value);
          if (cents != null) onChange(cents);
        }}
        onBlur={() => {
          setFocused(false);
          const cents = parseBRLToCents(text);
          if (cents == null) {
            setText(value ? centsToInput(value) : "");
            return;
          }
          onChange(cents);
          setText(cents ? centsToInput(cents) : "");
        }}
      />
    </Field>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center" role="dialog" aria-modal="true">
      <div className="max-h-screen w-full overflow-y-auto rounded-t-2xl border border-line bg-raised p-4 pb-8 md:max-w-lg md:rounded-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="font-display text-3xl uppercase leading-none">{title}</h2>
          <button type="button" className="min-h-11 px-2 text-sm text-metal" onClick={onClose}>
            Fechar
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-line px-2 py-0.5 text-xs uppercase tracking-wide text-amber">{children}</span>;
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center">
      <p className="font-display text-2xl uppercase">{title}</p>
      <p className="mt-1 text-sm text-metal">{body}</p>
    </div>
  );
}

export function Money({ cents, strong = false }: { cents: number; strong?: boolean }) {
  return <span className={`tabular-nums ${strong ? "text-amber" : ""} ${cents < 0 ? "text-danger" : ""}`}>{formatBRL(cents)}</span>;
}

export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <h1 className="font-display text-4xl uppercase leading-none">{title}</h1>
      {action}
    </div>
  );
}
