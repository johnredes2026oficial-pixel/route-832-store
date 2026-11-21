import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { runScenario } from "./selftest.ts";
import type { Q } from "./query.ts";

describe("regras comerciais", () => {
  it("fecha estoque, CMV, lucro e caixa", async () => {
    const sql = await readFile(new URL("../../../migrations/0002_route832.sql", import.meta.url), "utf8");
    const pg = new PGlite({
      parsers: {
        20: (v: string) => Number(v),
        1082: (v: string) => v,
      },
    });
    await pg.exec(sql);
    const q: Q = async (text, params) => {
      const result = await pg.query(text, params);
      return result.rows as never;
    };
    const lines = await runScenario(q, "user-test");
    assert.equal(lines.length, 7);
    const junk = await q<{ n: number }>(
      `select count(*)::int as n from products where name='__integrity_item__'`,
    );
    assert.equal(Number(junk[0]?.n), 1);
    await pg.close();
  });
});
