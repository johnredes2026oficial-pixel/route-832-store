import { dbSource, getPglite } from "@/lib/db";
import { BizError } from "@/lib/commerce/errors";
import type { Q } from "@/lib/commerce/query";

const OID_INT8 = 20;
const OID_DATE = 1082;

let poolPromise: Promise<import("pg").Pool> | null = null;

async function neonPool() {
  poolPromise ??= (async () => {
    const pg = await import("pg");
    pg.types.setTypeParser(OID_INT8, (v) => Number(v));
    pg.types.setTypeParser(OID_DATE, (v) => v);
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL ausente");
    return new pg.Pool({ connectionString: url, max: 5 });
  })();
  return poolPromise;
}

function normalize(e: unknown): Error {
  if (e instanceof BizError) return new Error(e.message);
  const code = typeof e === "object" && e && "code" in e ? String((e as { code: string }).code) : "";
  if (code === "23505") return new Error("Já existe um registro com esses dados");
  if (code === "23514") return new Error("A operação violaria a integridade do estoque");
  if (e instanceof Error) return e;
  return new Error("Não foi possível salvar");
}

export async function withTx<T>(fn: (q: Q) => Promise<T>, opts?: { rollback?: boolean }): Promise<T> {
  try {
    if (dbSource === "pglite") {
      const pg = await getPglite();
      try {
        return await pg.transaction(async (tx) => {
          const q: Q = async (text, params) => (await tx.query(text, params ?? [])).rows as never;
          const value = await fn(q);
          if (opts?.rollback) await tx.rollback();
          return value;
        });
      } catch (e) {
        throw e;
      }
    }
    const pool = await neonPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const q: Q = async (text, params) => (await client.query(text, params ?? [])).rows;
      try {
        const value = await fn(q);
        await client.query(opts?.rollback ? "ROLLBACK" : "COMMIT");
        return value;
      } catch (e) {
        try {
          await client.query("ROLLBACK");
        } catch {
          /* connection already closed */
        }
        throw e;
      }
    } finally {
      client.release();
    }
  } catch (e) {
    throw normalize(e);
  }
}
