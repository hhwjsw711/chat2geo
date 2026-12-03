import React from "react";
import ApiDocsViewer from "@/components/api-keys/api-docs-viewer";
import {
  API_DOCS_ARTICLE_HTML,
  API_DOCS_BASE_URL,
  API_DOCS_LAST_UPDATED_ISO,
  API_DOCS_TOC,
} from "@/lib/georetina-api-docs-data";

export const metadata = {
  title: "GeoRetina AI API Key API v1 Reference",
  description:
    "API v1 reference for server-side integrations using GeoRetina AI API keys.",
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
