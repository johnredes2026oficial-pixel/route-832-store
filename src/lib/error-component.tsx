import type { ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

const FALLBACK_MESSAGE = "Algo quebrou nesta tela. Recarregue e tente de novo.";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return FALLBACK_MESSAGE;
}

export function AppErrorComponent({ error }: ErrorComponentProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-asphalt px-6 text-center text-paper">
      <TriangleAlert className="size-10 text-amber" aria-hidden="true" />
      <h1 className="font-display text-3xl uppercase">A rota parou</h1>
      <p className="max-w-md text-sm break-words text-metal">{errorMessage(error)}</p>
    </main>
  );
}
