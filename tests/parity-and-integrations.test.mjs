import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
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
    authLayout.includes("登录 Chat2Geo") && authLayout.includes('lang="zh-CN"'),
    "Auth layout must use localized Chinese Chat2Geo auth title and zh-CN lang"
  );
  assert.ok(
    authLayout.includes('defaultTheme="system"'),
    "Auth layout must default theme to system to match app.georetina.ai"
  );
  assert.ok(authLayout.includes('from "sonner"'), "Auth layout must use sonner Toaster");

  const notFoundPage = fs.readFileSync(path.join(ROOT, "app/global-not-found.tsx"), "utf8");
  assert.ok(
    notFoundPage.includes("坐标超出地图范围。") && notFoundPage.includes("页面未找到 - Chat2Geo"),
    "Global 404 page must show localized Chat2Geo 404 screen"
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

  // Also ensure createPaddleTransaction does NOT pass successUrl as checkout.url
  // (which fails Paddle domain approval on public HTTPS hosts before Paddle.js overlay opens)
  const { createPaddleTransaction } = await import("../lib/billing/paddle.ts");
  const origFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(String(init?.body ?? "{}"));
    return new Response(
      JSON.stringify({
        data: { id: "txn_test_overlay", status: "draft", checkout: { url: "https://app.chat2geo.com?_ptxn=txn_test_overlay" } },
      }),
      { status: 201, headers: { "content-type": "application/json" } }
    );
  };
  try {
    const tx = await createPaddleTransaction({
      config: {
        apiKey: "pdl_sdbx_apikey_test",
        environment: "sandbox",
        baseUrl: "https://sandbox-api.paddle.com",
        clientToken: "test_token",
        webhookSecret: secret,
      },
      priceId: "pri_test_pro",
      userId: "user_1",
      email: "user@example.com",
      plan: "Pro",
      successUrl: "https://app.chat2geo.com/usage?checkout=success",
    });
    assert.equal(tx.transactionId, "txn_test_overlay");
    assert.equal(
      capturedBody?.checkout,
      undefined,
      "createPaddleTransaction must omit checkout.url so unapproved domains do not 400"
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("OAuth CSRF state, token refresh, 401 retry, and error-path cookie preservation work for Google Drive & OneDrive", async () => {
  const {
    computeAccessTokenCookieMaxAge,
    executeWithOAuthToken,
    generateOAuthState,
    OAuthUpstreamError,
    refreshOAuthAccessToken,
    verifyOAuthState,
  } = await import("../lib/integrations/oauth.ts");

  const state = generateOAuthState();
  assert.ok(state.length >= 32, "OAuth state should have strong entropy");
  assert.equal(verifyOAuthState(state, state), true);
  assert.equal(verifyOAuthState(state, state + "x"), false);
  assert.equal(verifyOAuthState(null, state), false);
  assert.equal(verifyOAuthState("", ""), false);

  assert.equal(computeAccessTokenCookieMaxAge(3600), 3540);
  assert.equal(computeAccessTokenCookieMaxAge(120), 60);
  assert.equal(computeAccessTokenCookieMaxAge(30), 15);
  assert.equal(computeAccessTokenCookieMaxAge(undefined), 3540);

  const googleConfig = {
    provider: "google-drive",
    clientId: "goog-client",
    clientSecret: "goog-secret",
    redirectUri: "http://localhost:3000/api/auth/google-drive/callback",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scopes: ["https://www.googleapis.com/auth/drive.file"],
  };
  const oneDriveConfig = {
    provider: "microsoft-onedrive",
    clientId: "ms-client",
    clientSecret: "ms-secret",
    redirectUri: "http://localhost:3000/api/auth/onedrive/callback",
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["Files.ReadWrite", "User.Read", "offline_access"],
  };

  const origFetch = globalThis.fetch;
  const captured = [];
  globalThis.fetch = async (url, init) => {
    captured.push({ url: String(url), body: String(init?.body ?? "") });
    if (String(url).includes("oauth2.googleapis.com")) {
      return new Response(
        JSON.stringify({ access_token: "goog_new_access", expires_in: 3600 }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (String(url).includes("login.microsoftonline.com")) {
      const form = new URLSearchParams(String(init?.body ?? ""));
      if (form.get("refresh_token") === "ms_revoked_rt") {
        return new Response(
          JSON.stringify({ error: "invalid_grant", error_description: "Refresh token expired" }),
          { status: 400, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          access_token: "ms_new_access",
          refresh_token: "ms_rotated_rt",
          expires_in: 3600,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  try {
    // 1. Direct refresh for Google Drive (no scope required)
    const gToken = await refreshOAuthAccessToken(googleConfig, "goog_rt_1");
    assert.equal(gToken.access_token, "goog_new_access");
    const gForm = new URLSearchParams(captured[0].body);
    assert.equal(gForm.get("grant_type"), "refresh_token");
    assert.equal(gForm.get("refresh_token"), "goog_rt_1");
    assert.equal(gForm.get("client_id"), "goog-client");
    assert.equal(gForm.get("client_secret"), "goog-secret");

    // 2. Direct refresh for OneDrive (must include scope & return rotated refresh_token)
    const mToken = await refreshOAuthAccessToken(oneDriveConfig, "ms_rt_1");
    assert.equal(mToken.access_token, "ms_new_access");
    assert.equal(mToken.refresh_token, "ms_rotated_rt");
    const mForm = new URLSearchParams(captured[1].body);
    assert.equal(mForm.get("grant_type"), "refresh_token");
    assert.equal(mForm.get("refresh_token"), "ms_rt_1");
    assert.equal(mForm.get("scope"), "Files.ReadWrite User.Read offline_access");

    // 3. Stale access token gets 401 -> automatically refreshes and retries once
    const usedTokens = [];
    const retryResult = await executeWithOAuthToken({
      existingAccessToken: "stale_access",
      refreshToken: "goog_rt_1",
      config: googleConfig,
      notConnectedMessage: "Google Drive not connected",
      fallbackErrorMessage: "Failed",
      run: async (tok) => {
        usedTokens.push(tok);
        if (tok === "stale_access") {
          throw new OAuthUpstreamError("Google Drive list failed (401)", 401);
        }
        return ["file1.geojson"];
      },
    });
    assert.equal(retryResult.ok, true);
    assert.deepEqual(usedTokens, ["stale_access", "goog_new_access"]);
    assert.equal(retryResult.refreshed?.access_token, "goog_new_access");

    // 4. Refresh succeeds then upstream fails with 503 -> rotated refresh_token is still returned for cookie persistence
    const errWithRotated = await executeWithOAuthToken({
      existingAccessToken: null,
      refreshToken: "ms_rt_1",
      config: oneDriveConfig,
      notConnectedMessage: "OneDrive not connected",
      fallbackErrorMessage: "Failed",
      run: async () => {
        throw new OAuthUpstreamError("OneDrive list failed (503)", 503);
      },
    });
    assert.equal(errWithRotated.ok, false);
    assert.equal(errWithRotated.status, 502);
    assert.equal(errWithRotated.refreshed?.refresh_token, "ms_rotated_rt");

    // 5. Stale access token + revoked refresh token -> 401 OAUTH_REQUIRED and clears stale cookie
    const revokedResult = await executeWithOAuthToken({
      existingAccessToken: "stale_ms_access",
      refreshToken: "ms_revoked_rt",
      config: oneDriveConfig,
      notConnectedMessage: "OneDrive not connected",
      fallbackErrorMessage: "Failed",
      run: async () => {
        throw new OAuthUpstreamError("OneDrive list failed (401)", 401);
      },
    });
    assert.equal(revokedResult.ok, false);
    assert.equal(revokedResult.status, 401);
    assert.equal(revokedResult.code, "OAUTH_REQUIRED");
    assert.equal(revokedResult.clearAccessToken, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Paddle webhook deduplicates sequential AND concurrent event_id deliveries without double-crediting", async () => {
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

    const buildSignedRequest = (eventId) => {
      const payload = JSON.stringify({
        event_id: eventId,
        event_type: "transaction.completed",
        data: {
          id: `txn_${eventId}`,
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
      return new Request("http://localhost:3000/api/billing/paddle/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paddle-signature": `ts=${ts};h1=${sig}`,
        },
        body: payload,
      });
    };

    // Concurrent race test: Promise.all on identical event_id must credit only once
    const beforeRace = getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit;
    const [raceA, raceB] = await Promise.all([
      POST(buildSignedRequest("evt_race_01")),
      POST(buildSignedRequest("evt_race_01")),
    ]);
    assert.equal(raceA.status, 200);
    assert.equal(raceB.status, 200);
    const [jsonA, jsonB] = await Promise.all([raceA.json(), raceB.json()]);
    const dupFlags = [Boolean(jsonA.duplicate), Boolean(jsonB.duplicate)].sort();
    assert.deepEqual(dupFlags, [false, true], "Exactly one concurrent delivery must be marked duplicate");
    const afterRace = getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit;
    assert.equal(afterRace, beforeRace + 50, "Concurrent duplicate webhook must credit +50 once, not +100");

    // Sequential retry test
    const replay = await POST(buildSignedRequest("evt_race_01"));
    assert.equal(replay.status, 200);
    const replayJson = await replay.json();
    assert.equal(replayJson.duplicate, true);
    assert.equal(
      getUsageSummary(userId, "USER", "Essentials").analysisCreditsLimit,
      afterRace,
      "Sequential retried event_id must NOT double-credit"
    );
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    if (prevSecret === undefined) delete process.env.PADDLE_WEBHOOK_SECRET;
    else process.env.PADDLE_WEBHOOK_SECRET = prevSecret;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Upload grants and streaming proxy share the 20 MB cap and abort oversized chunked bodies early", async () => {
  const os = await import("node:os");
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-upload-cap-"));
  process.env.CHAT2GEO_DATA_DIR = tmpDir;

  try {
    const { POST: createGrant } = await import("../app/api/v1/uploads/grants/route.ts");
    const { PUT: putProxy } = await import("../app/api/v1/uploads/proxy/route.ts");

    // 1. Grant route rejects 50 MB upfront (matches 20 MB proxy limit)
    const oversizedGrantRes = await createGrant(
      new Request("http://localhost:3000/api/v1/uploads/grants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          file_name: "too-big.geojson",
          content_type: "application/geo+json",
          size_bytes: 50 * 1024 * 1024,
        }),
      })
    );
    assert.equal(oversizedGrantRes.status, 400);
    const oversizedGrantJson = await oversizedGrantRes.json();
    assert.equal(oversizedGrantJson.error?.code, "FILE_TOO_LARGE");

    // 2. Valid grant succeeds
    const okGrantRes = await createGrant(
      new Request("http://localhost:3000/api/v1/uploads/grants", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          file_name: "stream-test.bin",
          content_type: "application/octet-stream",
          size_bytes: 1024,
        }),
      })
    );
    assert.equal(okGrantRes.status, 201);
    const okGrantJson = await okGrantRes.json();
    const uploadUrl = okGrantJson.upload_url;
    assert.ok(typeof uploadUrl === "string" && uploadUrl.includes("/api/v1/uploads/proxy"));

    // 3. Chunked stream (no Content-Length) exceeding 20 MB aborts early before producing all chunks
    let producedChunks = 0;
    const totalScheduledChunks = 40; // 40 * 1 MB = 40 MB if unbounded
    const chunkedStream = new ReadableStream({
      pull(controller) {
        if (producedChunks >= totalScheduledChunks) {
          controller.close();
          return;
        }
        producedChunks += 1;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
    });

    const chunkedReq = new Request(uploadUrl, {
      method: "PUT",
      body: chunkedStream,
      duplex: "half",
    });
    const proxyRes = await putProxy(chunkedReq);
    assert.equal(proxyRes.status, 413);
    const proxyJson = await proxyRes.json();
    assert.equal(proxyJson.error?.code, "PAYLOAD_TOO_LARGE");
    assert.ok(
      producedChunks <= 22,
      `Expected early stream abort around 21 MB, but read ${producedChunks} MB`
    );
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("/api/sendfeedback dispatches via Resend when RESEND_API_KEY + RECIPIENT_EMAIL are set and falls back cleanly", async () => {
  const prevEnv = {
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RECIPIENT_EMAIL: process.env.RECIPIENT_EMAIL,
    SENDER_EMAIL: process.env.SENDER_EMAIL,
    MAILGUN_API_KEY: process.env.MAILGUN_API_KEY,
    MAILGUN_DOMAIN: process.env.MAILGUN_DOMAIN,
  };
  const origFetch = globalThis.fetch;

  try {
    const { POST: sendFeedback } = await import("../app/(main)/api/sendfeedback/route.ts");

    // 1. Resend configured (no SENDER_EMAIL -> defaults to onboarding@resend.dev)
    process.env.RESEND_API_KEY = "re_test_key_123";
    process.env.RECIPIENT_EMAIL = "owner@example.com";
    delete process.env.SENDER_EMAIL;
    delete process.env.MAILGUN_API_KEY;
    delete process.env.MAILGUN_DOMAIN;

    let capturedUrl = "";
    let capturedHeaders = null;
    let capturedBody = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init?.headers ?? null;
      capturedBody = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const okRes = await sendFeedback(
      new Request("http://localhost:3000/api/sendfeedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category: "Bug", message: "Resend test message" }),
      })
    );
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.deepEqual(okJson, { submitted: true, delivery: "email", provider: "resend" });
    assert.equal(capturedUrl, "https://api.resend.com/emails");
    assert.equal(capturedHeaders?.Authorization, "Bearer re_test_key_123");
    assert.equal(capturedBody?.from, "Chat2Geo <onboarding@resend.dev>");
    assert.deepEqual(capturedBody?.to, ["owner@example.com"]);
    assert.match(capturedBody?.subject, /Bug/);

    // 2. Resend API error returns 502
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ message: "Invalid API key" }), { status: 403 });
    const failRes = await sendFeedback(
      new Request("http://localhost:3000/api/sendfeedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "Should trigger 502" }),
      })
    );
    assert.equal(failRes.status, 502);

    // 3. Unconfigured falls back cleanly to recorded
    delete process.env.RESEND_API_KEY;
    const recRes = await sendFeedback(
      new Request("http://localhost:3000/api/sendfeedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "Fallback log test" }),
      })
    );
    assert.equal(recRes.status, 200);
    assert.deepEqual(await recRes.json(), { submitted: true, delivery: "recorded" });
  } finally {
    globalThis.fetch = origFetch;
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
  }
});

test("listOneDriveFiles preserves legacy /GeoRetina exports alongside /Chat2Geo and middleware excludes manifest.json", async () => {
  const { listOneDriveFiles } = await import("../lib/integrations/oauth.ts");
  const origFetch = globalThis.fetch;

  try {
    const requestedUrls = [];
    globalThis.fetch = async (url) => {
      const target = String(url);
      requestedUrls.push(target);
      if (target.includes("/root:/Chat2Geo:/children")) {
        return new Response(
          JSON.stringify({
            value: [
              {
                id: "new-1",
                name: "new-roi.geojson",
                size: 120,
                lastModifiedDateTime: "2026-12-06T10:00:00Z",
                file: { mimeType: "application/geo+json" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (target.includes("/root:/GeoRetina:/children")) {
        return new Response(
          JSON.stringify({
            value: [
              {
                id: "legacy-1",
                name: "old-export.geojson",
                size: 240,
                lastModifiedDateTime: "2026-12-05T10:00:00Z",
                file: { mimeType: "application/geo+json" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          value: [
            {
              id: "root-1",
              name: "root.csv",
              size: 50,
              lastModifiedDateTime: "2026-12-04T10:00:00Z",
              file: { mimeType: "text/csv" },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const files = await listOneDriveFiles("test-token");
    assert.deepEqual(
      files.map((f) => f.name),
      ["Chat2Geo/new-roi.geojson", "GeoRetina/old-export.geojson", "root.csv"]
    );
    assert.ok(requestedUrls.some((u) => u.includes("/root:/Chat2Geo:/children")));
    assert.ok(requestedUrls.some((u) => u.includes("/root:/GeoRetina:/children")));
  } finally {
    globalThis.fetch = origFetch;
  }

  const middlewareSrc = fs.readFileSync(path.join(ROOT, "middleware.ts"), "utf8");
  assert.ok(
    middlewareSrc.includes("manifest.json"),
    "middleware.ts matcher must exclude public/manifest.json from auth session handling"
  );
});

test("Chinese examplePrompts preserve selected ROI, missing-location clarification, and Dynamic World routing", async () => {
  const {
    detectAnalysisType,
    extractLocationFromPrompt,
    hasExplicitAnalysisIntent,
    isConceptualOrGreetingPrompt,
    isExplicitEnglishPrompt,
  } = await import("../lib/geospatial/chat-prompt-intent.ts");

  const chatBoxSrc = fs.readFileSync(
    path.join(ROOT, "features/chat/components/chat-response-box/chat-response-box.tsx"),
    "utf8"
  );
  const templates = Array.from(
    chatBoxSrc.matchAll(/template:\s*\n?\s*"([^"]+)"/g),
    (m) => m[1]
  );
  assert.equal(templates.length, 3, "Expected 3 starter examplePrompts in chat-response-box.tsx");

  const expectedTypes = ["lulc_change", "lulc_dynamic_world", "urban_heat_island"];
  templates.forEach((tpl, idx) => {
    assert.equal(
      extractLocationFromPrompt(tpl),
      undefined,
      `Unreplaced placeholder template should not extract a location: ${tpl}`
    );
    assert.equal(
      hasExplicitAnalysisIntent(tpl),
      true,
      `Starter template should have explicit analysis intent: ${tpl}`
    );
    assert.equal(
      detectAnalysisType(tpl),
      expectedTypes[idx],
      `Starter template #${idx + 1} routed to unexpected analysis type: ${tpl}`
    );

    const withSelectedRoi = tpl.replace("[@研究区]", "@我的试验田");
    assert.equal(
      extractLocationFromPrompt(withSelectedRoi),
      undefined,
      `Selected ROI substitution must not trigger bogus location override: ${withSelectedRoi}`
    );
  });

  // Real Chinese geographic place names must still extract cleanly without temporal prefixes
  assert.equal(
    extractLocationFromPrompt("分析丽水市 2023 年夏季的城市热岛效应空间分布"),
    "丽水市"
  );
  assert.equal(
    extractLocationFromPrompt("分析 2023 年夏季的丽水市城市热岛效应"),
    "丽水市"
  );
  assert.equal(
    extractLocationFromPrompt("分析中山市 2024 年夏季城市热岛效应"),
    "中山市"
  );
  assert.equal(
    extractLocationFromPrompt("分析盐城市 2024 年土地覆盖"),
    "盐城市"
  );
  assert.equal(
    extractLocationFromPrompt("分析聊城市 2024 年城市热岛效应"),
    "聊城市"
  );
  assert.equal(
    extractLocationFromPrompt("分析大城市 2024 年热岛效应"),
    undefined
  );
  assert.equal(
    extractLocationFromPrompt("分析北京市朝阳区 2024 年热岛效应"),
    "北京市朝阳区"
  );
  assert.equal(
    extractLocationFromPrompt("分析上海市浦东新区 2020-2024 年土地覆盖变化"),
    "上海市浦东新区"
  );
  assert.equal(
    extractLocationFromPrompt("分析天津市和平区 2024 年热岛效应"),
    "天津市和平区"
  );
  // Multi-city comparison & generic scope modifiers must not merge into bogus compound regions
  assert.equal(
    extractLocationFromPrompt("对比上海市和北京市 2024 年热岛效应"),
    "Beijing"
  );
  assert.equal(
    extractLocationFromPrompt("北京市与上海市 2024 年土地覆盖对比"),
    "Beijing"
  );
  assert.equal(
    extractLocationFromPrompt("分析上海市周边地区 2024 年洪水风险"),
    "Shanghai"
  );
  assert.equal(
    extractLocationFromPrompt("分析深圳市全市 2024 年植被覆盖"),
    "Shenzhen"
  );
  assert.equal(
    extractLocationFromPrompt("分析杭州市各区 2024 年热岛效应"),
    "Hangzhou"
  );
  assert.equal(
    extractLocationFromPrompt("分析盐城市周边地区 2024 年洪水风险"),
    "盐城市"
  );
  assert.equal(
    extractLocationFromPrompt("分析凉山彝族自治州全州 2024 年野火风险"),
    "凉山彝族自治州"
  );
  assert.equal(
    extractLocationFromPrompt("分析凉山彝族自治州整州 2024 年野火风险"),
    "凉山彝族自治州"
  );
  assert.equal(
    extractLocationFromPrompt("分析黔东南苗族侗族自治州从江县 2024 年森林覆盖率"),
    "黔东南苗族侗族自治州从江县"
  );
  assert.equal(
    extractLocationFromPrompt("分析西双版纳傣族自治州景洪市 2024 年森林覆盖率"),
    "西双版纳傣族自治州景洪市"
  );
  assert.equal(
    extractLocationFromPrompt("对比盐城市和新疆维吾尔自治区 2024 年土地覆盖"),
    "盐城市"
  );
  assert.equal(
    extractLocationFromPrompt("温州市至宁波市 2024 年热岛效应"),
    "温州市"
  );
  assert.equal(
    extractLocationFromPrompt("温州市比宁波市 2024 年热岛更严重"),
    "温州市"
  );
  assert.equal(
    extractLocationFromPrompt("分析盐城市沿海地区 2024 年洪水风险"),
    "盐城市"
  );
  assert.equal(
    extractLocationFromPrompt("分析盐城市港区 2024 年洪水风险"),
    "盐城市"
  );
  assert.equal(
    extractLocationFromPrompt("分析桂林市全州县 2024 年森林覆盖率"),
    "桂林市全州县"
  );
  assert.equal(
    extractLocationFromPrompt("分析广州市从化区 2024 年植被覆盖"),
    "广州市从化区"
  );
  assert.equal(
    extractLocationFromPrompt("分析瓯江流域 2024 年洪水风险"),
    "瓯江流域"
  );
  assert.equal(
    extractLocationFromPrompt("分析卧龙自然保护区 2024 年土地覆盖"),
    "卧龙自然保护区"
  );
  assert.equal(
    extractLocationFromPrompt("分析三江源自然保护区 2024 年土地覆盖"),
    "三江源自然保护区"
  );
  assert.equal(
    extractLocationFromPrompt("监测太湖 2024 年植被变化"),
    "太湖"
  );
  assert.equal(
    extractLocationFromPrompt("统计西双版纳 2024 年森林覆盖率"),
    "西双版纳"
  );
  assert.equal(
    extractLocationFromPrompt("分析自然保护区 2024 年土地覆盖"),
    undefined
  );
  assert.equal(
    extractLocationFromPrompt("统计 @我的试验田 2020 年夏季的森林覆盖率与植被 NDVI 分布"),
    undefined
  );
  assert.equal(
    extractLocationFromPrompt("查看 @朝阳区试验田 2024 年土地覆盖"),
    undefined
  );
  // Bracketed @[...] mentions with spaces must be stripped completely
  assert.equal(
    extractLocationFromPrompt("查看 @[试验田 北京] 2024 年土地覆盖"),
    undefined
  );
  assert.equal(
    isExplicitEnglishPrompt("/compose_insights @[Central Park, New York]"),
    false
  );
  assert.equal(
    isExplicitEnglishPrompt("Analyze urban heat island in Tokyo"),
    true
  );

  // Chinese greeting & conceptual prompts must be recognized without ASCII \b failures
  assert.equal(isConceptualOrGreetingPrompt("你好"), true);
  assert.equal(isConceptualOrGreetingPrompt("你能做什么？"), true);
  assert.equal(isConceptualOrGreetingPrompt("什么是 NDVI？"), true);
  assert.equal(isConceptualOrGreetingPrompt("分析当前区域的 NDVI 变化"), false);

  // Canonical BackendRoiGeometry sources ("geocoded", "uploaded", "api") must have Chinese UI labels
  const chatInputSrc = fs.readFileSync(
    path.join(ROOT, "components/workspace/chat-input-v2.tsx"),
    "utf8"
  );
  const insightsViewerSrc = fs.readFileSync(
    path.join(ROOT, "components/workspace/insights-viewer.tsx"),
    "utf8"
  );
  for (const key of ['"geocoded"', '"uploaded"', '"api"']) {
    assert.ok(
      chatInputSrc.includes(`case ${key}:`),
      `chat-input-v2.tsx formatRoiSourceLabel must map ${key}`
    );
  }
  for (const key of ["geocoded:", "uploaded:", "api:"]) {
    assert.ok(
      insightsViewerSrc.includes(key),
      `insights-viewer.tsx ROI_SOURCE_DISPLAY_LABELS must map ${key}`
    );
  }

  // Canonical plan codes (including singular/lowercase variants) must always localize to Chinese in UI
  const { formatPlanLabelZh } = await import("../lib/utils/plan-labels.ts");
  assert.equal(formatPlanLabelZh("Essentials"), "入门版");
  assert.equal(formatPlanLabelZh("essentials"), "入门版");
  assert.equal(formatPlanLabelZh("Essential"), "入门版");
  assert.equal(formatPlanLabelZh("Pro"), "专业版");
  assert.equal(formatPlanLabelZh("Enterprise"), "企业版");
  assert.equal(formatPlanLabelZh("Trial"), "免费试用");
  assert.equal(formatPlanLabelZh(null), "—");

  const billingRenewSrc = fs.readFileSync(
    path.join(ROOT, "app/(standalone)/billing/renew/page.tsx"),
    "utf8"
  );
  assert.ok(
    !billingRenewSrc.includes("{currentPlan}"),
    "billing/renew/page.tsx must render localized currentPlanLabel instead of raw {currentPlan}"
  );

  // Report category & cloud storage MIME type helpers must localize legacy English strings
  const { formatReportCategoryZh, formatCloudMimeTypeZh } = await import(
    "../lib/utils/report-labels.ts"
  );
  assert.equal(
    formatReportCategoryZh("LAND & CONSERVATION · GEE"),
    "土地覆盖与生态保护 · GEE"
  );
  assert.equal(
    formatReportCategoryZh("CLIMATE & HAZARD RISK · ERA5"),
    "气候与灾害风险 · ERA5"
  );
  assert.equal(
    formatReportCategoryZh("OPERATIONAL WEATHER FORECAST"),
    "气象预报与作业天气"
  );
  assert.equal(
    formatReportCategoryZh("GEOSPATIAL INSIGHTS REPORT"),
    "地理空间洞察报告"
  );
  assert.equal(
    formatReportCategoryZh("LAND COVER & URBAN CANOPY ASSESSMENT"),
    "土地覆盖与城市冠层评估"
  );
  assert.equal(
    formatReportCategoryZh("DEFORESTATION & LAND CHANGE ASSESSMENT"),
    "毁林与土地变化评估"
  );
  assert.equal(
    formatReportCategoryZh("CLIMATE & PHYSICAL HAZARD SCREENING"),
    "气候与物理灾害风险筛查"
  );
  assert.equal(formatReportCategoryZh("气候与城市热风险 · GEE"), "气候与城市热风险 · GEE");
  assert.equal(formatReportCategoryZh(""), "地理空间洞察报告");

  assert.equal(
    formatCloudMimeTypeZh("application/vnd.google-apps.folder"),
    "文件夹"
  );
  assert.equal(formatCloudMimeTypeZh("application/geo+json"), "GeoJSON 矢量文件");
  assert.equal(
    formatCloudMimeTypeZh("application/geo+json; charset=utf-8"),
    "GeoJSON 矢量文件"
  );
  assert.equal(formatCloudMimeTypeZh("text/csv; charset=utf-8"), "CSV 表格");
  assert.equal(formatCloudMimeTypeZh("application/octet-stream"), "通用文件");
  assert.equal(formatCloudMimeTypeZh("image/tiff"), "GeoTIFF / TIFF 影像");
  assert.equal(formatCloudMimeTypeZh("image/webp"), "图片文件");
  assert.equal(formatCloudMimeTypeZh("text/xml"), "文本文件");
  assert.equal(formatCloudMimeTypeZh(null), "文件");

  // Chinese-only job titles must fall back to job.id in Content-Disposition instead of collapsing to "-"
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-asset-name-"));
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  process.env.CHAT2GEO_DATA_DIR = tmpDir;
  try {
    const { resolveRequestContext } = await import("../lib/backend/auth.ts");
    const { createAnalysisJob } = await import("../lib/backend/store.ts");
    const { GET: getAnalysisAsset } = await import(
      "../app/api/v1/analysis-assets/[jobId]/[kind]/route.ts"
    );
    const probeReq = new Request("http://localhost:3000/api/v1/analysis-assets/job-zh-1/csv");
    const ctx = await resolveRequestContext(probeReq);
    assert.ok(ctx, "dev test request context must resolve");
    createAnalysisJob({
      id: "job-zh-1",
      userId: ctx.userId,
      analysisType: "urban_heat_island",
      title: "城市热岛效应分析 — 北京市",
      status: "succeeded",
      progress: 100,
      engine: "gee",
      stats: {
        table: {
          headers: ["指标", "数值"],
          rows: [["地表温度", "35.2 °C"]],
        },
      },
      createdAt: new Date().toISOString(),
    });
    const csvRes = await getAnalysisAsset(probeReq, {
      params: Promise.resolve({ jobId: "job-zh-1", kind: "csv" }),
    });
    assert.equal(csvRes.status, 200);
    assert.equal(
      csvRes.headers.get("content-disposition"),
      'attachment; filename="job-zh-1.csv"'
    );
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const reportViewerSrc = fs.readFileSync(
    path.join(ROOT, "components/workspace/report-viewer.tsx"),
    "utf8"
  );
  assert.ok(
    !reportViewerSrc.includes("{report.category}"),
    "report-viewer.tsx must format report.category via formatReportCategoryZh"
  );
  assert.ok(
    !reportViewerSrc.includes("${escapeHtml(report.category)}"),
    "report-viewer.tsx HTML export must format report.category via formatReportCategoryZh"
  );

  const { ANALYSIS_CATALOG } = await import("../lib/geospatial/analysis-engine.ts");
  assert.equal(ANALYSIS_CATALOG.length, 14);
  for (const item of ANALYSIS_CATALOG) {
    assert.ok(
      /^[a-z0-9_]+$/.test(item.id),
      `ANALYSIS_CATALOG id '${item.id}' must remain a canonical ASCII identifier`
    );
    assert.ok(
      /[\u4e00-\u9fff]/.test(item.name),
      `ANALYSIS_CATALOG name for '${item.id}' must be localized in Chinese`
    );
    assert.ok(
      /[\u4e00-\u9fff]/.test(item.category),
      `ANALYSIS_CATALOG category for '${item.id}' must be localized in Chinese`
    );
    assert.ok(
      /[\u4e00-\u9fff]/.test(item.description),
      `ANALYSIS_CATALOG description for '${item.id}' must be localized in Chinese`
    );
  }
});

test("Chinese upload filenames download safely via RFC 5987 Content-Disposition and quota terms stay consistent", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chat2geo-upload-zh-"));
  const prevDir = process.env.CHAT2GEO_DATA_DIR;
  process.env.CHAT2GEO_DATA_DIR = tmpDir;
  try {
    const { resolveRequestContext } = await import("../lib/backend/auth.ts");
    const { createDocument } = await import("../lib/backend/store.ts");
    const { createUploadGrant, storeUploadGrantPayload } = await import(
      "../lib/backend/protocol-store.ts"
    );
    const { GET: downloadUpload } = await import(
      "../app/api/v1/uploads/[uploadId]/download/route.ts"
    );
    const probeReq = new Request("http://localhost:3000/api/v1/uploads/probe/download");
    const ctx = await resolveRequestContext(probeReq);
    assert.ok(ctx, "dev test request context must resolve");

    const doc = createDocument(ctx.userId, {
      name: "北京市边界.geojson",
      type: "GEOJSON",
      mimeType: "application/geo+json",
      sizeBytes: 32,
      pages: 1,
      contentText: '{"type":"FeatureCollection","features":[]}',
      ownerName: "用户",
    });

    const res = await downloadUpload(
      new Request(`http://localhost:3000/api/v1/uploads/${doc.id}/download`),
      { params: Promise.resolve({ uploadId: doc.id }) }
    );
    assert.equal(res.status, 200);
    const disp = res.headers.get("content-disposition") || "";
    assert.ok(
      /^[\x20-\x7e]+$/.test(disp),
      `Content-Disposition must be pure ASCII ByteString, got: ${disp}`
    );
    assert.ok(
      disp.includes(`filename="upload-${doc.id}.geojson"`),
      `Pure non-ASCII stem must fall back to non-dotfile ASCII filename, got: ${disp}`
    );
    assert.ok(
      disp.includes("filename*=UTF-8''" + encodeURIComponent("北京市边界.geojson")),
      `Content-Disposition must include RFC 5987 UTF-8 filename, got: ${disp}`
    );

    const grant = createUploadGrant({
      userId: ctx.userId,
      fileName: "分析结果_上海.csv",
      contentType: "text/csv",
      sizeBytes: 18,
    });
    storeUploadGrantPayload(ctx.userId, grant.id, {
      contentText: "指标,数值\n温度,35.2\n",
      sizeBytes: 18,
    });
    const grantRes = await downloadUpload(
      new Request(`http://localhost:3000/api/v1/uploads/${grant.id}/download`),
      { params: Promise.resolve({ uploadId: grant.id }) }
    );
    assert.equal(grantRes.status, 200);
    const grantDisp = grantRes.headers.get("content-disposition") || "";
    assert.ok(/^[\x20-\x7e]+$/.test(grantDisp));
    assert.ok(
      grantDisp.includes(`filename="upload-${grant.id}.csv"`),
      `Pure non-ASCII stem with underscore must fall back to non-dotfile ASCII filename, got: ${grantDisp}`
    );
    assert.ok(
      grantDisp.includes("filename*=UTF-8''" + encodeURIComponent("分析结果_上海.csv"))
    );

    for (const trickyName of ["中文.", "中文.."]) {
      const trickyDoc = createDocument(ctx.userId, {
        name: trickyName,
        type: "TXT",
        mimeType: "text/plain",
        sizeBytes: 4,
        pages: 1,
        contentText: "test",
        ownerName: "用户",
      });
      const trickyRes = await downloadUpload(
        new Request(`http://localhost:3000/api/v1/uploads/${trickyDoc.id}/download`),
        { params: Promise.resolve({ uploadId: trickyDoc.id }) }
      );
      assert.equal(trickyRes.status, 200);
      const trickyDisp = trickyRes.headers.get("content-disposition") || "";
      assert.ok(
        trickyDisp.includes(`filename="upload-${trickyDoc.id}"`),
        `Trailing-dot non-ASCII name '${trickyName}' must not emit '.'/'..', got: ${trickyDisp}`
      );
    }
  } finally {
    if (prevDir === undefined) delete process.env.CHAT2GEO_DATA_DIR;
    else process.env.CHAT2GEO_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Geocoder language cache isolation & autocomplete fallback language forwarding (offline)
  const prevFetch = globalThis.fetch;
  const prevGoogleKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  const prevGooglePubKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_SERVER_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  globalThis.fetch = async () => {
    throw new Error("offline test");
  };
  try {
    const { geocodeLocation, autocompletePlaces } = await import(
      "../lib/geospatial/geocoder.ts"
    );
    const bjZh = await geocodeLocation("Beijing", { language: "zh-CN" });
    assert.equal(bjZh[0]?.name, "北京市");
    assert.equal(bjZh[0]?.displayName, "中国北京市");

    const bjEn = await geocodeLocation("Beijing", { language: "en" });
    assert.equal(bjEn[0]?.name, "Beijing, China");
    assert.equal(bjEn[0]?.displayName, "Beijing, China");

    const tokyoAutoZh = await autocompletePlaces("Tokyo", { language: "zh-CN" });
    assert.equal(tokyoAutoZh[0]?.title, "日本东京");
  } finally {
    globalThis.fetch = prevFetch;
    if (prevGoogleKey !== undefined) process.env.GOOGLE_MAPS_SERVER_API_KEY = prevGoogleKey;
    if (prevGooglePubKey !== undefined) process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = prevGooglePubKey;
  }

  // Settings modal must invoke localizeMfaError across enroll, verify, and disable flows
  const settingsModalSrc = fs.readFileSync(
    path.join(ROOT, "components/settings/settings-modal.tsx"),
    "utf8"
  );
  const mfaErrorCalls = settingsModalSrc.match(/localizeMfaError\(/g) ?? [];
  assert.ok(
    mfaErrorCalls.length >= 5,
    `Expected localizeMfaError to be used in enroll/catch/challenge/verify/disable paths, found ${mfaErrorCalls.length} calls`
  );

  for (const rel of [
    "app/api/billing/paddle/checkout/route.ts",
    "app/api/tasks/[id]/run/route.ts",
    "app/api/v1/analyses/route.ts",
    "app/api/v1/chats/start/route.ts",
    "app/api/v1/chats/[chatId]/messages/route.ts",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!src.includes("点数包"), `${rel} must use 积分包 instead of 点数包`);
    assert.ok(!src.includes("分析额度已用尽"), `${rel} must use 分析积分已用尽 instead of 分析额度已用尽`);
  }
});

test("25. Basemap tiles, geocoder/places defaults, and Paddle checkout default to Simplified Chinese", async () => {
  // 1. Google Map Tiles session payload & bounded locale resolution
  const {
    buildBasemapSessionPayload,
    resolveBasemapLocale,
    DEFAULT_BASEMAP_LOCALE,
  } = await import("../lib/geospatial/google-map-tiles.ts");
  assert.equal(DEFAULT_BASEMAP_LOCALE, "zh-CN");
  assert.equal(resolveBasemapLocale(undefined), "zh-CN");
  assert.equal(resolveBasemapLocale("fr-FR"), "zh-CN");
  assert.equal(resolveBasemapLocale("en-US"), "en-US");

  for (const basemapType of ["roadmap", "hybrid", "satellite"]) {
    const zhPayload = buildBasemapSessionPayload(basemapType);
    assert.equal(zhPayload.language, "zh-CN");
    assert.equal(zhPayload.region, "CN");
    const enPayload = buildBasemapSessionPayload(basemapType, "en-US");
    assert.equal(enPayload.language, "en-US");
    assert.equal(enPayload.region, "US");
  }

  const { getBasemapTileUrlTemplate, getBasemapPreviewUrl } = await import(
    "../lib/geospatial/basemap-attribution.ts"
  );
  assert.ok(getBasemapTileUrlTemplate("roadmap").includes("lang=zh-CN"));
  assert.ok(getBasemapTileUrlTemplate("hybrid").includes("lang=zh-CN"));
  assert.ok(getBasemapPreviewUrl("satellite").includes("lang=zh-CN"));

  // Workspace & Studio basemap pickers must use getBasemapPreviewUrl (no hardcoded non-lang URLs)
  for (const rel of [
    "components/workspace/insights-viewer.tsx",
    "components/studio/studio-ribbon.tsx",
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(
      src.includes('getBasemapPreviewUrl("satellite")') &&
        src.includes('getBasemapPreviewUrl("roadmap")') &&
        src.includes('getBasemapPreviewUrl("hybrid")'),
      `${rel} must use getBasemapPreviewUrl for all basemap picker previews`
    );
    assert.ok(
      !src.includes("/api/services/google-maps/basemaps/"),
      `${rel} must not hardcode basemap preview URLs without lang=zh-CN`
    );
  }

  // 3D photorealistic basemap must configure Simplified Chinese (zh-CN / CN)
  const map3dSrc = fs.readFileSync(
    path.join(ROOT, "components/workspace/google-photorealistic-3d.tsx"),
    "utf8"
  );
  assert.ok(
    map3dSrc.includes("&language=zh-CN&region=CN"),
    "google-photorealistic-3d.tsx must pass language=zh-CN&region=CN to Maps JS API script"
  );
  assert.ok(
    map3dSrc.includes('language: "zh-CN"') && map3dSrc.includes('region: "CN"'),
    "google-photorealistic-3d.tsx must set language and region on Map3DElement"
  );

  // 2. Geocoder & Places default to zh-CN even when query is Latin/English and options.language is omitted
  const prevFetch = globalThis.fetch;
  const prevGoogleKey = process.env.GOOGLE_MAPS_API_KEY;
  const prevGooglePubKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  globalThis.fetch = async () => {
    throw new Error("offline test");
  };
  try {
    const { geocodeLocation, autocompletePlaces, geocodePlaceById } =
      await import("../lib/geospatial/geocoder.ts");
    const defaultBj = await geocodeLocation("Beijing");
    assert.equal(defaultBj[0]?.name, "北京市");
    assert.equal(defaultBj[0]?.displayName, "中国北京市");

    const explicitEnBj = await geocodeLocation("Beijing", { language: "en" });
    assert.equal(explicitEnBj[0]?.name, "Beijing, China");

    const defaultTokyoAuto = await autocompletePlaces("Tokyo");
    assert.equal(defaultTokyoAuto[0]?.title, "日本东京");

    // Verify geocodePlaceById forwards default zh-CN and isolates cache per language
    process.env.GOOGLE_MAPS_API_KEY = "test-google-key";
    const capturedUrls = [];
    globalThis.fetch = async (url) => {
      const urlStr = String(url);
      capturedUrls.push(urlStr);
      const isEn = urlStr.includes("language=en");
      return new Response(
        JSON.stringify({
          status: "OK",
          results: [
            {
              place_id: "ChIJTestPlaceId",
              formatted_address: isEn ? "Tokyo, Japan" : "日本东京都",
              address_components: [
                { long_name: isEn ? "Tokyo" : "东京都" },
              ],
              geometry: {
                location: { lat: 35.6762, lng: 139.6503 },
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const placeZh = await geocodePlaceById("ChIJTestPlaceId");
    assert.equal(placeZh?.name, "东京都");
    assert.equal(placeZh?.displayName, "日本东京都");
    assert.ok(capturedUrls[0]?.includes("language=zh-CN"));

    const placeEn = await geocodePlaceById("ChIJTestPlaceId", { language: "en" });
    assert.equal(placeEn?.name, "Tokyo");
    assert.equal(placeEn?.displayName, "Tokyo, Japan");
    assert.equal(capturedUrls.length, 2);
    assert.ok(capturedUrls[1]?.includes("language=en"));
  } finally {
    globalThis.fetch = prevFetch;
    if (prevGoogleKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = prevGoogleKey;
    else delete process.env.GOOGLE_MAPS_API_KEY;
    if (prevGooglePubKey !== undefined) process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY = prevGooglePubKey;
    else delete process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  }

  // 3. Paddle Billing Simplified Chinese locale (zh-Hans)
  const { PADDLE_CHECKOUT_LOCALE, appendPaddleCheckoutLocale } = await import(
    "../lib/billing/paddle-client.ts"
  );
  assert.equal(PADDLE_CHECKOUT_LOCALE, "zh-Hans");
  assert.equal(
    appendPaddleCheckoutLocale("https://checkout.paddle.com/pay?_ptxn=txn_123"),
    "https://checkout.paddle.com/pay?_ptxn=txn_123&locale=zh-Hans"
  );
  assert.equal(
    appendPaddleCheckoutLocale("https://checkout.paddle.com/pay?_ptxn=txn_123&locale=en"),
    "https://checkout.paddle.com/pay?_ptxn=txn_123&locale=en"
  );
});

test("26. Studio compact layout avoids embedded desktop misclassification, keeps map mounted, and guards narrow mobile layouts", async () => {
  const { isStudioCompactViewport, useStudioStore } = await import(
    "../stores/use-studio-store.ts"
  );

  const prevWindow = globalThis.window;
  try {
    // 1. Desktop embedded iframe (~579px wide inside 1440px top window) must NOT be compact
    const desktopTop = { innerWidth: 1440 };
    globalThis.window = { innerWidth: 579, top: desktopTop };
    assert.equal(isStudioCompactViewport("embedded"), false);
    assert.equal(isStudioCompactViewport("full"), true);

    useStudioStore.getState().resetLayout("embedded");
    let state = useStudioStore.getState();
    assert.equal(state.compactLayout, false);
    assert.equal(state.dockOpen, true);
    useStudioStore.getState().setContentsOpen(true);
    state = useStudioStore.getState();
    assert.equal(state.contentsOpen, true);
    assert.equal(state.dockOpen, true);

    // 2. Mobile embedded iframe inside 390px top window IS compact
    const mobileTop = { innerWidth: 390 };
    globalThis.window = { innerWidth: 326, top: mobileTop };
    assert.equal(isStudioCompactViewport("embedded"), true);

    // 3. Desktop full Studio shrinking across 768px atomically collapses both panes so overlays never stack
    const desktopFull = { innerWidth: 1440 };
    desktopFull.top = desktopFull;
    globalThis.window = desktopFull;
    useStudioStore.getState().resetLayout("full");
    state = useStudioStore.getState();
    assert.equal(state.compactLayout, false);
    assert.equal(state.contentsOpen, true);
    assert.equal(state.dockOpen, true);

    useStudioStore.getState().setCompactLayout(true);
    state = useStudioStore.getState();
    assert.equal(state.compactLayout, true);
    assert.equal(state.contentsOpen, false);
    assert.equal(state.dockOpen, false);

    // First-click toggle opens Contents; opening Dock or a tool closes Contents exclusively
    useStudioStore.getState().setContentsOpen(true);
    assert.equal(useStudioStore.getState().contentsOpen, true);
    assert.equal(useStudioStore.getState().dockOpen, false);

    useStudioStore.getState().openToolInDock("buffer");
    assert.equal(useStudioStore.getState().dockOpen, true);
    assert.equal(useStudioStore.getState().contentsOpen, false);

    useStudioStore.getState().setContentsOpen(true);
    assert.equal(useStudioStore.getState().contentsOpen, true);
    assert.equal(useStudioStore.getState().dockOpen, false);
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  // 4. StudioWorkbench renders a single StudioMapCanvas instance (never unmounts on resize)
  const workbenchSrc = fs.readFileSync(
    path.join(ROOT, "components/studio/studio-workbench.tsx"),
    "utf8"
  );
  const mapCanvasMatches = workbenchSrc.match(/<StudioMapCanvas\b/g) ?? [];
  assert.equal(
    mapCanvasMatches.length,
    1,
    `Expected exactly 1 <StudioMapCanvas> mount site in studio-workbench.tsx, found ${mapCanvasMatches.length}`
  );

  // 5. Knowledge-base search wrapper uses a wrapping flex-basis on narrow screens
  const kbSrc = fs.readFileSync(
    path.join(ROOT, "app/(main)/knowledge-base/page.tsx"),
    "utf8"
  );
  assert.ok(
    kbSrc.includes("basis-[240px]"),
    "Knowledge-base search wrapper must set basis-[240px] so mobile wraps the Add Document button instead of crushing the input"
  );

  // 6. SettingsModal right-pane ScrollArea overrides Radix display:table wrapper for truncation
  const settingsSrc = fs.readFileSync(
    path.join(ROOT, "components/settings/settings-modal.tsx"),
    "utf8"
  );
  assert.ok(
    settingsSrc.includes("[&>[data-radix-scroll-area-viewport]>div]:!block"),
    "SettingsModal right-pane ScrollArea must override Radix display:table wrapper"
  );
});
