// POST /api/log: receives game results from the browser and writes them to Airtable.
// The token stays on the server. Never read it from client code or give it a VITE_ name.
export const config = { maxDuration: 60 };

const TABLES = new Set([
  "Animal Diagnosis", "Pattern Completion", "Word Association", "Decision Stories",
  "Memory Pair Match", "Table Pool", "Bowling",
]);
const FIELDS = new Set([
  "Date", "Time", "Game", "Type", "Label", "Correct", "Tries", "Elapsed (s)",
  "Score", "Total", "Duration (s)", "Answered", "Drop-Off", "Ease Rating", "Enjoy Rating", "Platform",
  "Moves", "Matches", "Final Score", "Rolls", "Shots", "Balls Sunk",
  "Difficulty", "Mode", "AI Difficulty", "Winner",
]);
const MAX_RECORDS = 100;
const MAX_TEXT = 200;
const BATCH_SIZE = 10;            // Airtable's limit per create request
const RATE_LIMIT_WAIT_MS = 30000; // Airtable rejects everything for 30s after a 429

const isPlainObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const validValue = v => (typeof v === "string" && v.length <= MAX_TEXT) || (typeof v === "number" && Number.isFinite(v));

function validate(body) {
  if (!isPlainObject(body)) return "Expected a JSON object";
  if (!TABLES.has(body.table)) return "Unknown table";
  if (!Array.isArray(body.records) || body.records.length < 1 || body.records.length > MAX_RECORDS) return "Invalid records";
  for (const fields of body.records) {
    if (!isPlainObject(fields) || Object.keys(fields).length === 0) return "Invalid record";
    for (const [name, value] of Object.entries(fields)) {
      if (!FIELDS.has(name)) return "Unknown field";
      if (!validValue(value)) return "Invalid field value";
    }
  }
  return null;
}

// Stops other websites' pages from posting here. It is not authentication.
function isCrossSite(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try { return new URL(origin).host !== req.headers.host; } catch { return true; }
}

export function createHandler({ fetchFn = (...args) => fetch(...args), wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (isCrossSite(req)) return res.status(403).json({ error: "Forbidden" });

    let body;
    try { body = req.body; } catch { return res.status(400).json({ error: "Invalid JSON" }); }
    const problem = validate(body);
    if (problem) return res.status(400).json({ error: problem });

    // The VITE_ names are a temporary fallback so logging keeps working until the new variables are set in Vercel.
    const token = process.env.AIRTABLE_TOKEN || process.env.VITE_AIRTABLE_TOKEN;
    const baseId = process.env.AIRTABLE_BASE_ID || process.env.VITE_AIRTABLE_BASE_ID;
    if (!token || !baseId) {
      console.error("Airtable logging is not configured: set AIRTABLE_TOKEN and AIRTABLE_BASE_ID");
      return res.status(500).json({ error: "Logging is not configured" });
    }

    const { table, records } = body;
    const send = batch => fetchFn(`https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ records: batch.map(fields => ({ fields })) }),
    });

    let saved = 0, waited = false;
    try {
      // One batch at a time, to stay under Airtable's 5 requests per second.
      for (let i = 0; i < records.length; i += BATCH_SIZE) {
        const batch = records.slice(i, i + BATCH_SIZE);
        let response = await send(batch);
        if (response.status === 429 && !waited) {
          waited = true;
          await wait(RATE_LIMIT_WAIT_MS);
          response = await send(batch);
        }
        if (!response.ok) {
          console.error(`Airtable rejected "${table}": HTTP ${response.status}, saved ${saved} of ${records.length}`, await response.text());
          return res.status(502).json({ error: "Could not save results", saved });
        }
        saved += batch.length;
      }
    } catch (e) {
      console.error(`Airtable request failed for "${table}": saved ${saved} of ${records.length}`, e);
      return res.status(502).json({ error: "Could not save results", saved });
    }
    return res.status(200).json({ saved });
  };
}

export default createHandler();
