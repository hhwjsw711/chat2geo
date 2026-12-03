import { OpenAIEmbeddings } from "@langchain/openai";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";

const openAIApiKey: string = process.env.OPENAI_API_KEY || "sk-placeholder";

export const generateChunks = new RecursiveCharacterTextSplitter({
  chunkSize: 800,
  chunkOverlap: 80,
  lengthFunction: (input) => input.length,
});

export const generateEmbeddings = new OpenAIEmbeddings(
  {
    openAIApiKey,
    modelName: "text-embedding-3-large",
  },
  { maxRetries: 3 }
);
