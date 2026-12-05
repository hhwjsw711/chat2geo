import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { getLlmProviderInfo } from "../lib/ai/provider.ts";
import {
  cosineSimilarity,
  getEmbeddingProviderInfo,
  padEmbeddingToVectorDim,
} from "../lib/ai/embeddings.ts";
import {
  hasScope,
  isApiKeyToken,
  isSessionAuth,
  resolveRequestContext,
} from "../lib/backend/auth.ts";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function withEnv(overrides, fn) {
  const keys = Object.keys(overrides);
  const prev = new Map();
  for (const k of keys) {
    prev.set(k, process.env[k]);
    if (overrides[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = overrides[k];
    }
  }
  const restore = () => {
    for (const [k, v] of prev.entries()) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  try {
    const res = fn();
    if (res && typeof res.then === "function") {
      return res.finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

test("LLM provider selection follows DeepSeek -> OpenAI -> Google -> Azure -> none and rejects placeholders", () => {
  const clearAll = {
    DEEPSEEK_API_KEY: undefined,
    DEEPSEEK_MODEL: undefined,
    OPENAI_API_KEY: undefined,
    OPENAI_MODEL: undefined,
    GOOGLE_GENERATIVE_AI_API_KEY: undefined,
    GEMINI_MODEL: undefined,
    AZURE_OPENAI_API_KEY: undefined,
    AZURE_RESOURCE_NAME: undefined,
    AZURE_OPENAI_ENDPOINT: undefined,
    AZURE_OPENAI_MODEL: undefined,
  };

  withEnv(clearAll, () => {
    assert.equal(getLlmProviderInfo().provider, "none");
    assert.equal(getLlmProviderInfo().configured, false);
  });

  withEnv(
    {
      ...clearAll,
      DEEPSEEK_API_KEY: "sk-placeholder-123456",
      OPENAI_API_KEY: "your_openai_key_here",
      GOOGLE_GENERATIVE_AI_API_KEY: "short",
    },
    () => {
      assert.equal(getLlmProviderInfo().provider, "none");
    }
  );

  withEnv(
    {
      ...clearAll,
      DEEPSEEK_API_KEY: "sk-real-deepseek-key",
      OPENAI_API_KEY: "sk-real-openai-key",
    },
    () => {
      const info = getLlmProviderInfo();
      assert.equal(info.provider, "deepseek");
      assert.equal(info.configured, true);
    }
  );

  withEnv(
    {
      ...clearAll,
      OPENAI_API_KEY: "sk-real-openai-key",
      GOOGLE_GENERATIVE_AI_API_KEY: "AIzaRealGoogleKey123",
    },
    () => {
      assert.equal(getLlmProviderInfo().provider, "openai");
    }
  );

  withEnv(
    {
      ...clearAll,
      GOOGLE_GENERATIVE_AI_API_KEY: "AIzaRealGoogleKey123",
      AZURE_OPENAI_API_KEY: "az-real-key-12345",
      AZURE_RESOURCE_NAME: "my-azure",
    },
    () => {
      assert.equal(getLlmProviderInfo().provider, "google");
    }
  );

  withEnv(
    {
      ...clearAll,
      AZURE_OPENAI_API_KEY: "az-real-key-12345",
    },
    () => {
      assert.equal(
        getLlmProviderInfo().provider,
        "none",
        "Azure requires resource name or endpoint"
      );
    }
  );

  withEnv(
    {
      ...clearAll,
      AZURE_OPENAI_API_KEY: "az-real-key-12345",
      AZURE_RESOURCE_NAME: "my-azure",
    },
    () => {
      assert.equal(getLlmProviderInfo().provider, "azure");
    }
  );
});

test("Embedding provider selection follows SiliconFlow -> OpenAI -> Google -> null and padding preserves cosine similarity", () => {
  const clearAll = {
    SILICONFLOW_API_KEY: undefined,
    SILICONFLOW_EMBEDDING_MODEL: undefined,
    OPENAI_API_KEY: undefined,
    OPENAI_EMBEDDING_MODEL: undefined,
    GOOGLE_GENERATIVE_AI_API_KEY: undefined,
    GOOGLE_EMBEDDING_MODEL: undefined,
  };

  withEnv(clearAll, () => {
    assert.equal(getEmbeddingProviderInfo(), null);
  });

  withEnv(
    {
      ...clearAll,
      SILICONFLOW_API_KEY: "placeholder-key-12345",
      OPENAI_API_KEY: "sk-real-openai-key",
    },
    () => {
      assert.equal(getEmbeddingProviderInfo()?.provider, "openai");
    }
  );

  withEnv(
    {
      ...clearAll,
      SILICONFLOW_API_KEY: "sk-real-siliconflow",
      OPENAI_API_KEY: "sk-real-openai-key",
    },
    () => {
      const info = getEmbeddingProviderInfo();
      assert.equal(info?.provider, "siliconflow");
      assert.equal(info?.model, "BAAI/bge-m3");
    }
  );

  const a = [3, 4, 5, 6];
  const b = [1, 2, 3, 4];
  const simRaw = cosineSimilarity(a, b);
  const simPadded = cosineSimilarity(
    padEmbeddingToVectorDim(a, 3072),
    padEmbeddingToVectorDim(b, 3072)
  );
  assert.ok(
    Math.abs(simRaw - simPadded) < 1e-12,
    `Expected padded cosine ${simPadded} to equal raw cosine ${simRaw}`
  );
});

test("Auth helpers enforce API key prefixes, scope mapping, and fail-closed production mode", async () => {
  assert.equal(isApiKeyToken("grai_abc"), true);
  assert.equal(isApiKeyToken("gr_live_abc"), true);
  assert.equal(isApiKeyToken("gr_test_abc"), true);
  assert.equal(isApiKeyToken("sk-not-georetina"), false);

  const sessionCtx = {
    userId: "u1",
    email: "u@example.com",
    name: "U",
    role: "USER",
    tier: "Essentials",
    authMethod: "supabase",
  };
  assert.equal(isSessionAuth(sessionCtx), true);
  assert.equal(hasScope(sessionCtx, "roi:write"), true);

  const readKeyCtx = {
    ...sessionCtx,
    authMethod: "api-key",
    scopes: ["read"],
  };
  assert.equal(isSessionAuth(readKeyCtx), false);
  assert.equal(hasScope(readKeyCtx, "roi:read"), true);
  assert.equal(hasScope(readKeyCtx, "roi:write"), false);

  const analysesKeyCtx = {
    ...sessionCtx,
    authMethod: "api-key",
    scopes: ["analyses"],
  };
  assert.equal(hasScope(analysesKeyCtx, "analyses:write"), true);
  assert.equal(hasScope(analysesKeyCtx, "projects:write"), false);

  await withEnv(
    {
      NODE_ENV: "production",
      NEXT_PUBLIC_SUPABASE_URL: undefined,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      ALLOW_LOCAL_DEV_AUTH: "true",
    },
    async () => {
      const ctx = await resolveRequestContext(new Request("http://localhost/api/v1/usage"));
      assert.equal(ctx, null, "Production auth must fail closed even when Supabase env vars are missing");
    }
  );
});

test("every env var documented in .env.example is referenced in source code", () => {
  const envExample = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
  const documented = Array.from(
    envExample.matchAll(/^([A-Z][A-Z0-9_]*)=/gm),
    (m) => m[1]
  );

  const codeBlobParts = [];
  for (const rel of [
    "app",
    "components",
    "features",
    "lib",
    "stores",
    "utils",
    "middleware.ts",
    "next.config.ts",
  ]) {
    const abs = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      codeBlobParts.push(fs.readFileSync(abs, "utf8"));
      continue;
    }
    const stack = [abs];
    while (stack.length > 0) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          codeBlobParts.push(fs.readFileSync(full, "utf8"));
        }
      }
    }
  }
  const allCode = codeBlobParts.join("\n");

  const unused = documented.filter((name) => !allCode.includes(`process.env.${name}`));
  assert.deepEqual(
    unused,
    [],
    `.env.example contains unreferenced env vars: ${unused.join(", ")}`
  );
});
