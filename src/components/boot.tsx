import { Shield } from "./shield";

export function Boot({ title = "Abrindo a loja" }: { title?: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-asphalt px-6 text-paper">
      <div className="text-center">
        <Shield className="mx-auto h-20 w-20" />
        <p className="mt-4 font-display text-4xl tracking-wide">ROUTE 832</p>
        <p className="text-sm text-metal">{title}</p>
      </div>
    </main>
  );
}
