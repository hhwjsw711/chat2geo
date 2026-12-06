import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();

test("tech stack & UI component libraries align with app.georetina.ai", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };

  assert.match(deps.next, /^[\^~]?16\.3\./, `Expected next 16.3.x, got ${deps.next}`);
  assert.match(deps.react, /^[\^~]?19\.3\./, `Expected react 19.3.x, got ${deps.react}`);
  assert.match(deps["react-dom"], /^[\^~]?19\.3\./, `Expected react-dom 19.3.x, got ${deps["react-dom"]}`);
  assert.match(deps["maplibre-gl"], /^[\^~]?6\.4\./, `Expected maplibre-gl 6.4.x, got ${deps["maplibre-gl"]}`);

  for (const requiredLib of [
    "react-resizable-panels",
    "@dnd-kit/core",
    "@dnd-kit/sortable",
    "@dnd-kit/utilities",
    "recharts",
    "sonner",
    "cmdk",
    "driver.js",
    "shiki",
    "streamdown",
    "@paddle/paddle-js",
    "@blocknote/core",
    "@blocknote/react",
  ]) {
    assert.ok(deps[requiredLib], `Missing required parity package: ${requiredLib}`);
  }
});

test("CSS animations (82/82 keyframes), auth layout title, radius override, and deduplicated fonts", () => {
  const animCss = fs.readFileSync(path.join(ROOT, "styles/georetina-animations.css"), "utf8");
  const keyframeMatches = [...animCss.matchAll(/@keyframes\s+([a-zA-Z0-9_-]+)/g)];
  const uniqueKeyframes = new Set(keyframeMatches.map((m) => m[1]));
  assert.ok(
    uniqueKeyframes.size >= 82,
    `Expected at least 82 unique @keyframes, found ${uniqueKeyframes.size}`
  );

  const authCss = fs.readFileSync(path.join(ROOT, "app/(auth)/styles.css"), "utf8");
  assert.ok(
    authCss.includes("georetina-tokens.css"),
    "Auth CSS must import georetina-tokens.css so --radius: 1rem and .dark tokens match app.georetina.ai/login"
  );
  assert.ok(
    !authCss.includes("--radius: 0.5rem"),
    "Auth CSS must not override --radius back to 0.5rem after georetina-tokens.css"
  );

  const authLayout = fs.readFileSync(path.join(ROOT, "app/(auth)/layout.tsx"), "utf8");
  assert.ok(
    authLayout.includes("Login to GeoRetina AI Platform"),
    "Auth layout must use exact GeoRetina auth title"
  );
  assert.ok(
    authLayout.includes('defaultTheme="system"'),
    "Auth layout must default theme to system to match app.georetina.ai"
  );
  assert.ok(authLayout.includes('from "sonner"'), "Auth layout must use sonner Toaster");

  const notFoundPage = fs.readFileSync(path.join(ROOT, "app/global-not-found.tsx"), "utf8");
  assert.ok(
    notFoundPage.includes("Lost in the map.") && notFoundPage.includes("Page Not Found - GeoRetina AI"),
    "Global 404 page must match GeoRetina AI's 'Lost in the map.' screen"
  );

  assert.ok(fs.existsSync(path.join(ROOT, "app/fonts/GeistVF.woff")), "Shared GeistVF.woff missing");
  assert.ok(
    fs.existsSync(path.join(ROOT, "app/fonts/GeistMonoVF.woff")),
    "Shared GeistMonoVF.woff missing"
  );
  assert.ok(
    !fs.existsSync(path.join(ROOT, "app/(auth)/fonts")),
    "Duplicate app/(auth)/fonts should be removed"
  );
});

test("all 53 canonical /api/v1 endpoints and /studio/embed exist", () => {
  assert.ok(
    fs.existsSync(path.join(ROOT, "app/(standalone)/studio/embed/page.tsx")),
    "/studio/embed route must exist"
  );
  assert.ok(
    fs.existsSync(path.join(ROOT, "app/api/chat/visual-frame/route.ts")),
    "/api/chat/visual-frame route must exist"
  );

  const canonical = [
    ["GET", "app/api/v1/health/route.ts"],
    ["GET", "app/api/v1/capabilities/route.ts"],
    ["GET", "app/api/v1/auth/whoami/route.ts"],
    ["GET", "app/api/v1/usage/route.ts"],
    ["GET", "app/api/v1/analyses/catalog/route.ts"],
    ["GET", "app/api/v1/analyses/[id]/route.ts"],
    ["GET", "app/api/v1/analyses/[id]/progress/route.ts"],
    ["GET", "app/api/v1/jobs/[id]/route.ts"],
    ["GET", "app/api/v1/jobs/[id]/confirmation/route.ts"],
    ["POST", "app/api/v1/jobs/[id]/confirmation/route.ts"],
    ["POST", "app/api/v1/jobs/[id]/confirmation/replacement/route.ts"],
    ["GET", "app/api/v1/jobs/[id]/continuations/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/figures/[figureId]/[format]/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/files/[outputId]/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/outputs/[outputId]/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/outputs/[outputId]/render/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/rasters/[outputId]/route.ts"],
    ["POST", "app/api/v1/analysis-assets/[jobId]/refresh-tile-urls/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/tables/[outputId]/download/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/tables/[outputId]/rows/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/vector-exports/[vectorExportId]/geojson/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/vector-render-access/route.ts"],
    ["GET", "app/api/v1/analysis-assets/[jobId]/vectors/[outputId]/rows/route.ts"],
    ["GET", "app/api/v1/chats/route.ts"],
    ["POST", "app/api/v1/chats/route.ts"],
    ["DELETE", "app/api/v1/chats/route.ts"],
    ["POST", "app/api/v1/chats/start/route.ts"],
    ["GET", "app/api/v1/chats/[chatId]/messages/route.ts"],
    ["POST", "app/api/v1/chats/[chatId]/messages/route.ts"],
    ["GET", "app/api/v1/chats/[chatId]/messages/[messageId]/versions/route.ts"],
    ["POST", "app/api/v1/chats/[chatId]/messages/[messageId]/versions/route.ts"],
    ["GET", "app/api/v1/chats/[chatId]/turns/route.ts"],
    ["GET", "app/api/v1/chats/[chatId]/turns/[turnId]/route.ts"],
    ["POST", "app/api/v1/chats/[chatId]/turns/[turnId]/cancel/route.ts"],
    ["GET", "app/api/v1/chats/[chatId]/turns/[turnId]/events-token/route.ts"],
    ["POST", "app/api/v1/chats/[chatId]/turns/[turnId]/finalize/stream/route.ts"],
    ["GET", "app/api/v1/chat-turns/[requestId]/route.ts"],
    ["POST", "app/api/v1/chat-turns/[requestId]/cancel/route.ts"],
    ["GET", "app/api/v1/projects/route.ts"],
    ["GET", "app/api/v1/reports/[reportId]/route.ts"],
    ["GET", "app/api/v1/reports/[reportId]/content/route.ts"],
    ["GET", "app/api/v1/roi-geometries/route.ts"],
    ["GET", "app/api/v1/roi-geometries/[id]/route.ts"],
    ["GET", "app/api/v1/uploads/route.ts"],
    ["POST", "app/api/v1/uploads/grants/route.ts"],
    ["GET", "app/api/v1/uploads/[uploadId]/route.ts"],
    ["DELETE", "app/api/v1/uploads/[uploadId]/route.ts"],
    ["GET", "app/api/v1/uploads/[uploadId]/download/route.ts"],
    ["POST", "app/api/v1/uploads/[uploadId]/finalize/route.ts"],
    ["GET", "app/api/v1/vectors/[id]/route.ts"],
    ["DELETE", "app/api/v1/vectors/[id]/route.ts"],
    ["GET", "app/api/v1/memories/route.ts"],
    ["DELETE", "app/api/v1/memories/[memoryId]/route.ts"],
  ];

  assert.equal(canonical.length, 53);
  for (const [method, relPath] of canonical) {
    const abs = path.join(ROOT, relPath);
    assert.ok(fs.existsSync(abs), `Missing route file: ${relPath}`);
    const src = fs.readFileSync(abs, "utf8");
    const rx = new RegExp(`export\\s+async\\s+function\\s+${method}\\b`);
    assert.match(src, rx, `Route ${relPath} must export async function ${method}`);
  }
});

test("Paddle Billing v2 HMAC-SHA256 webhook verification enforces signature and replay window", async () => {
  const { verifyPaddleWebhookSignature } = await import("../lib/billing/paddle.ts");
  const secret = "pdl_ntfset_test_secret_12345";
  const body = JSON.stringify({ event_type: "transaction.completed", data: { id: "txn_01" } });
  const nowSec = Math.floor(Date.now() / 1000);
  const validHmac = crypto
    .createHmac("sha256", secret)
    .update(`${nowSec}:${body}`)
    .digest("hex");

  assert.equal(
    verifyPaddleWebhookSignature(body, `ts=${nowSec};h1=${validHmac}`, secret).valid,
    true,
    "Valid Paddle-Signature must verify"
  );
  assert.equal(
    verifyPaddleWebhookSignature(body + "tampered", `ts=${nowSec};h1=${validHmac}`, secret).valid,
    false,
    "Tampered body must fail verification"
  );
  const staleSec = nowSec - 600;
  const staleHmac = crypto
    .createHmac("sha256", secret)
    .update(`${staleSec}:${body}`)
    .digest("hex");
  assert.equal(
    verifyPaddleWebhookSignature(body, `ts=${staleSec};h1=${staleHmac}`, secret).valid,
    false,
    "Stale timestamp outside 5-minute window must be rejected"
  );
  assert.equal(
    verifyPaddleWebhookSignature(body, null, secret).valid,
    false,
    "Missing signature header must fail"
  );
});

test("OAuth CSRF state generator, constant-time verifier, and refresh helper work for Google Drive & OneDrive", async () => {
  const { generateOAuthState, verifyOAuthState, refreshOAuthAccessToken } = await import(
    "../lib/integrations/oauth.ts"
  );
  const state = generateOAuthState();
  assert.ok(state.length >= 32, "OAuth state should have strong entropy");
  assert.equal(verifyOAuthState(state, state), true);
  assert.equal(verifyOAuthState(state, state + "x"), false);
  assert.equal(verifyOAuthState(null, state), false);
  assert.equal(verifyOAuthState("", ""), false);
  assert.equal(typeof refreshOAuthAccessToken, "function");
});

test("Paddle webhook deduplicates retried event_id without double-crediting", async () => {
  const os = await import("node:os");
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  const prevSecret = process.env.PADDLE_WEBHOOK_SECRET;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-paddle-idemp-"));
  process.env.CHAT2GEO_DATA_DIR = tmpDir;
  process.env.PADDLE_WEBHOOK_SECRET = "pdl_ntfset_idemp_secret_999";

  try {
    const { POST } = await import("../app/api/billing/paddle/webhook/route.ts");
    const { getUsageSummary } = await import("../lib/backend/store.ts");
    const userId = "00000000-0000-4000-8000-000000000099";
    const before = getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit;

    const payload = JSON.stringify({
      event_id: "evt_01_duplicate_credit_test",
      event_type: "transaction.completed",
      data: {
        id: "txn_01_dup",
        customer_id: "ctm_01_dup",
        status: "completed",
        custom_data: { userId, creditPack: 50 },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto
      .createHmac("sha256", process.env.PADDLE_WEBHOOK_SECRET)
      .update(`${ts}:${payload}`)
      .digest("hex");

    const makeReq = () =>
      new Request("http://localhost:3000/api/billing/paddle/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paddle-signature": `ts=${ts};h1=${sig}`,
        },
        body: payload,
      });

    const first = await POST(makeReq());
    assert.equal(first.status, 200);
    const firstJson = await first.json();
    assert.equal(firstJson.received, true);
    assert.equal(firstJson.duplicate, undefined);

    const afterFirst = getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit;
    assert.equal(afterFirst, before + 50, "First delivery must credit +50");

    const second = await POST(makeReq());
    assert.equal(second.status, 200);
    const secondJson = await second.json();
    assert.equal(secondJson.received, true);
    assert.equal(secondJson.duplicate, true);

    const afterSecond = getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit;
    assert.equal(afterSecond, afterFirst, "Retried event_id must NOT double-credit");
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
