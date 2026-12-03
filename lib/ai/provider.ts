import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { azure } from "@ai-sdk/azure";
import type { LanguageModelV1 } from "ai";

export interface LlmProviderInfo {
  configured: boolean;
  provider: "deepseek" | "openai" | "google" | "azure" | "none";
  modelId: string;
}

export function getLlmProviderInfo(): LlmProviderInfo {
  if (process.env.DEEPSEEK_API_KEY) {
    return {
      configured: true,
      provider: "deepseek",
      modelId: process.env.DEEPSEEK_MODEL || "deepseek-chat",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      configured: true,
      provider: "openai",
      modelId: process.env.OPENAI_MODEL || "gpt-4o-mini",
    };
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return {
      configured: true,
      provider: "google",
      modelId: process.env.GEMINI_MODEL || "gemini-2.0-flash",
    };
  }
  if (process.env.AZURE_OPENAI_API_KEY) {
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
  if (process.env.DEEPSEEK_API_KEY) {
    const deepseek = createOpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
    });
    return deepseek(process.env.DEEPSEEK_MODEL || "deepseek-chat");
  }

  if (process.env.OPENAI_API_KEY) {
    const openai = createOpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
    return openai(process.env.OPENAI_MODEL || "gpt-4o-mini");
  }

  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const google = createGoogleGenerativeAI({
      apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    });
    return google(process.env.GEMINI_MODEL || "gemini-2.0-flash");
  }

  if (process.env.AZURE_OPENAI_API_KEY) {
    return azure(process.env.AZURE_OPENAI_MODEL || "gpt-4o");
  }

  return null;
}
