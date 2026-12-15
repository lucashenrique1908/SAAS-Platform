// Run after the API build. Only accepts the isolated loopback test service.
const { DataSource } = require("typeorm");
const { randomBytes, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const path = require("node:path");
const prefix = "saas_auth_test";
const name = "s15_" + randomBytes(8).toString("hex") + "_test";
const username = "saas_test";
const migrations = [
  path.resolve("apps/api/dist/database/migrations/*.js").replaceAll("\\", "/"),
];
const options = {
  type: "postgres",
  host: "127.0.0.1",
  port: 5433,
  username,
  password: process.env.POSTGRES_PASSWORD,
  synchronize: false,
  installExtensions: false,
  poolSize: 1,
};
const base = new DataSource({ ...options, database: prefix });
const target = new DataSource({ ...options, database: name, migrations });
const docker = (...args) =>
  execFileSync("docker", ["compose", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  })
    .toString()
    .trim();
async function verify(conn, database) {
  assert.equal(conn.options.database, database);
  assert.equal(conn.options.host, "127.0.0.1");
  assert.equal(conn.options.port, 5433);
  await conn.initialize();
  assert.deepEqual(
    await conn.query("SELECT current_database() AS db,current_user AS usr"),
    [{ db: database, usr: username }],
  );
  console.log("identity", database, username);
}
async function run() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(process.env.POSTGRES_DB, prefix);
  assert.equal(process.env.POSTGRES_PORT, "5433");
  assert.equal(process.env.POSTGRES_HOST, options.host);
  assert.equal(process.env.POSTGRES_USER, username);
  assert.equal(docker("port", "postgres-test", "5432"), "127.0.0.1:5433");
  await verify(base, prefix);
  await base.query("CREATE DATABASE " + name + " TEMPLATE template0");
  try {
    await verify(target, name);
    const applied = await target.runMigrations();
    console.log("fresh migrations", applied.length);
    const recent = applied.filter((m) => m.timestamp >= 1765900000000);
    assert.ok(recent.length >= 5);
    for (let i = 0; i < recent.length; i++) await target.undoLastMigration();
    assert.equal(
      (await target.query("SELECT to_regclass('support_tickets') AS t"))[0].t,
      null,
    );
    assert.equal((await target.runMigrations()).length, recent.length);
    console.log("down/up", recent.length);
    await target.query(
      "CREATE SCHEMA restore_probe; CREATE TABLE restore_probe.payments(id int PRIMARY KEY,cents int NOT NULL CHECK(cents>0));INSERT INTO restore_probe.payments VALUES (1,599),(2,5990)",
    );
    const read = () =>
      target.query("SELECT * FROM restore_probe.payments ORDER BY id");
    const before = await read();
    const args = ["compose", "exec", "-T", "postgres-test"];
    const dump = execFileSync(
      "docker",
      [
        ...args,
        "pg_dump",
        "-U",
        username,
        "-Fc",
        "-d",
        name,
        "-n",
        "restore_probe",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    console.log("sha256", createHash("sha256").update(dump).digest("hex"));
    await target.query("ALTER SCHEMA restore_probe RENAME TO lost_probe");
    await assert.rejects(read(), { code: "42P01" });
    execFileSync(
      "docker",
      [
        ...args,
        "pg_restore",
        "-U",
        username,
        "-d",
        name,
        "--single-transaction",
        "--exit-on-error",
      ],
      { input: dump, stdio: ["pipe", "pipe", "pipe"] },
    );
    assert.deepEqual(await read(), before);
    await assert.rejects(
      target.query("INSERT INTO restore_probe.payments VALUES(3,-1)"),
      { code: "23514" },
    );
    await assert.rejects(
      target.query("INSERT INTO restore_probe.payments VALUES(1,1)"),
      { code: "23505" },
    );
    console.log("restored", before.length, "rows; PK and CHECK verified");
  } finally {
    if (target.isInitialized) await target.destroy();
    if (/^s15_[0-9a-f]{16}_test$/.test(name))
      await base.query("DROP DATABASE " + name);
    console.log("disposable database removed");
  }
}
run()
  .catch((e) => {
    console.error(
      "drill failed",
      e.name,
      e.code,
      e.routine,
      e.constraint,
      e.stack
        ?.split("\n")
        .find((line) => line.includes("sprint-15-restore.cjs")),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    if (base.isInitialized) await base.destroy();
  });
