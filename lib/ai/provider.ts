import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { azure } from "@ai-sdk/azure";
import type { LanguageModelV1 } from "ai";

export interface LlmProviderInfo {
  configured: boolean;
  provider: "deepseek" | "openai" | "google" | "azure" | "none";
  modelId: string;
}

function isRealSecretKey(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 8) return false;
  return !/^(placeholder|sk-placeholder|your[-_]|changeme|none|null|xxx|test|dummy|fake)/i.test(
    trimmed
  );
}

function isAzureConfigured(): boolean {
  return (
    isRealSecretKey(process.env.AZURE_OPENAI_API_KEY) &&
    Boolean(
      process.env.AZURE_RESOURCE_NAME?.trim() ||
        process.env.AZURE_OPENAI_ENDPOINT?.trim()
    )
  );
}

export function getLlmProviderInfo(): LlmProviderInfo {
  if (isRealSecretKey(process.env.DEEPSEEK_API_KEY)) {
    return {
      configured: true,
      provider: "deepseek",
      modelId: process.env.DEEPSEEK_MODEL || "deepseek-chat",
    };
  }
  if (isRealSecretKey(process.env.OPENAI_API_KEY)) {
    return {
      configured: true,
      provider: "openai",
      modelId: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  if (isRealSecretKey(process.env.GOOGLE_GENERATIVE_AI_API_KEY)) {
    return {
      configured: true,
      provider: "google",
      modelId: process.env.GEMINI_MODEL || "gemini-2.0-flash",
    };
  }
  if (isAzureConfigured()) {
    return {
      configured: true,
      provider: "azure",
      modelId: process.env.AZURE_OPENAI_MODEL || "gpt-4o",
    };
  }
  return {
    configured: false,
    provider: "none",
    modelId: "open-data-geospatial-pipeline",
  };
}

export function getConfiguredLlmModel(): LanguageModelV1 | null {
  if (isRealSecretKey(process.env.DEEPSEEK_API_KEY)) {
    const deepseek = createOpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
    });
    return deepseek(process.env.DEEPSEEK_MODEL || "deepseek-chat");
  }

  if (isRealSecretKey(process.env.OPENAI_API_KEY)) {
    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
    return openai(process.env.OPENAI_MODEL || "gpt-4o-mini");
  }

  if (isRealSecretKey(process.env.GOOGLE_GENERATIVE_AI_API_KEY)) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google(process.env.GEMINI_MODEL || "gemini-2.0-flash");
  }

  if (isAzureConfigured()) {
    return azure(process.env.AZURE_OPENAI_MODEL || "gpt-4o");
  }

  return null;
}
