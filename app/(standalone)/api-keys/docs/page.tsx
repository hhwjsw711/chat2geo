import React from "react";
import ApiDocsViewer from "@/components/api-keys/api-docs-viewer";
import {
  API_DOCS_ARTICLE_HTML,
  API_DOCS_BASE_URL,
  API_DOCS_LAST_UPDATED_ISO,
  API_DOCS_TOC,
} from "@/lib/georetina-api-docs-data";

export const metadata = {
  title: "Chat2Geo API 密钥与 API v1 参考文档",
  description:
    "使用 Chat2Geo API 密钥进行服务端集成的 API v1 参考文档。",
};

export default function ApiKeysDocsPage() {
  return (
    <ApiDocsViewer
      baseUrl={API_DOCS_BASE_URL}
      lastUpdatedIso={API_DOCS_LAST_UPDATED_ISO}
      tocItems={API_DOCS_TOC}
      articleHtml={API_DOCS_ARTICLE_HTML}
    />
  );
}
