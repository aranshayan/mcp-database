import { describe, expect, it } from "vitest";
import { SqliteAdapter } from "../src/adapters/sqlite.js";
import { analyze } from "../src/sql-guard.js";
import { connect } from "./helpers.js";

describe("deny list and quoted names", () => {
  it.each([
    `SELECT "pg_read_file"('/etc/passwd')`,
    `SELECT pg_catalog."pg_reload_conf"()`,
    `SELECT "pg_terminate_backend" /* c */ (1)`,
    `SELECT "dblink_exec"('dbname=x', 'delete from t')`,
    `SELECT U&"pg_\\0072ead_file"('x')`,
  ])("blocks %s", (sql) => expect(analyze(sql, "postgres").kind).toBe("blocked"));

  it("blocks backtick and bracket forms", () => {
    expect(analyze("SELECT `load_file`('/etc/passwd')", "mysql").kind).toBe("blocked");
    expect(analyze("SELECT [load_extension]('x')", "sqlite").kind).toBe("blocked");
  });

  it("still allows quoted columns that only share a name", () => {
    expect(analyze('SELECT "dblink", "delete" FROM "pg_read_file"', "postgres").kind).toBe("read");
    expect(analyze("SELECT 'call \"pg_read_file\"(x)'", "postgres").kind).toBe("read");
  });
});

describe("sample_rows", () => {
  it("never returns more than maxRows", async () => {
    const adapter = await SqliteAdapter.open({ path: ":memory:", writable: true });
    const limits = { maxRows: 1, timeoutMs: 1000 };
    await adapter.execute("CREATE TABLE t (a)", [], limits);
    await adapter.execute("INSERT INTO t VALUES (1), (2), (3), (4), (5), (6)", [], limits);
    const h = await connect(adapter, { maxRows: 3 });
    expect((await h.call("sample_rows", { table: "t", limit: 40 })).data.rowCount).toBe(3);
    await h.close();
    await adapter.close();
  });
});
