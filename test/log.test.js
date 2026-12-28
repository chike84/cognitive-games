import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../api/log.js";

beforeEach(() => {
  process.env.AIRTABLE_TOKEN = "test-token";
  process.env.AIRTABLE_BASE_ID = "appTest";
  delete process.env.VITE_AIRTABLE_TOKEN;
  delete process.env.VITE_AIRTABLE_BASE_ID;
  console.error = () => {};
});

async function call({ statuses = [], method = "POST", headers = {}, body }) {
  const sent = [], waits = [];
  const fetchFn = async (url, options) => {
    sent.push({ url, options, records: JSON.parse(options.body).records });
    return new Response("{}", { status: statuses[sent.length - 1] ?? 200 });
  };
  const res = {
    setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; return this; },
  };
  await createHandler({ fetchFn, wait: async ms => { waits.push(ms); } })({ method, headers: { host: "games.test", ...headers }, body }, res);
  return { code: res.code, data: res.data, sent, waits };
}
const rows = n => Array.from({ length: n }, (_, i) => ({ Type: "question", Tries: i }));

test("sends records in order, in batches of 10", async () => {
  const r = await call({ body: { table: "Word Association", records: rows(26) } });
  assert.equal(r.code, 200);
  assert.deepEqual(r.data, { saved: 26 });
  assert.deepEqual(r.sent.map(s => s.records.length), [10, 10, 6]);
  assert.deepEqual(r.sent.flatMap(s => s.records.map(x => x.fields.Tries)), rows(26).map(x => x.Tries));
  assert.equal(r.sent[0].url, "https://api.airtable.com/v0/appTest/Word%20Association");
  assert.equal(r.sent[0].options.headers.Authorization, "Bearer test-token");
});

test("waits and retries once when rate limited", async () => {
  const ok = await call({ statuses: [200, 429, 200], body: { table: "Bowling", records: rows(12) } });
  assert.equal(ok.code, 200);
  assert.deepEqual(ok.waits, [30000]);
  assert.deepEqual(ok.sent[1].records, ok.sent[2].records);
  const bad = await call({ statuses: [429, 429], body: { table: "Bowling", records: rows(1) } });
  assert.equal(bad.code, 502);
  assert.equal(bad.sent.length, 2);
});

test("reports Airtable failures and how much was saved", async () => {
  const r = await call({ statuses: [200, 422], body: { table: "Bowling", records: rows(15) } });
  assert.equal(r.code, 502);
  assert.equal(r.data.saved, 10);
});

test("rejects invalid input without calling Airtable", async () => {
  for (const body of [
    undefined, "text", { table: "Other", records: rows(1) }, { table: "Bowling", records: [] },
    { table: "Bowling", records: rows(101) }, { table: "Bowling", records: [null] }, { table: "Bowling", records: [{}] },
    { table: "Bowling", records: [{ Nope: 1 }] }, { table: "Bowling", records: [{ Label: "x".repeat(201) }] },
    { table: "Bowling", records: [{ Label: { a: 1 } }] },
  ]) {
    const r = await call({ body });
    assert.equal(r.code, 400);
    assert.equal(r.sent.length, 0);
  }
});

test("only accepts same-site POSTs", async () => {
  const body = { table: "Bowling", records: rows(1) };
  assert.equal((await call({ method: "GET" })).code, 405);
  assert.equal((await call({ headers: { origin: "https://evil.test" }, body })).code, 403);
  assert.equal((await call({ headers: { origin: "https://games.test" }, body })).code, 200);
});

test("fails clearly when not configured", async () => {
  delete process.env.AIRTABLE_TOKEN;
  const r = await call({ body: { table: "Bowling", records: rows(1) } });
  assert.equal(r.code, 500);
  assert.equal(r.sent.length, 0);
});
