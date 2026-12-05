// GeoRetina AI API v1 & MCP Connector Reference — 100% aligned with implemented server routes

export interface ApiDocTocItem {
  id: string;
  label: string;
  level: 2 | 3;
}

export const API_DOCS_BASE_URL = "/api/v1";
export const API_DOCS_LAST_UPDATED_ISO = "2026-12-04";

export const API_DOCS_TOC: ApiDocTocItem[] = [
  { id: "quick-start", label: "Quick Start", level: 2 },
  { id: "endpoint-summary", label: "Endpoint Summary", level: 2 },
  { id: "common-conventions", label: "Common Conventions", level: 2 },
  { id: "authentication", label: "Authentication & Scopes", level: 3 },
  { id: "error-shape", label: "Standard Error Shape & Rate Limits", level: 3 },
  { id: "system-endpoints", label: "System, Auth & Usage", level: 2 },
  { id: "health-capabilities", label: "Health, WhoAmI & Capabilities", level: 3 },
  { id: "usage-billing", label: "Usage & Billing", level: 3 },
  { id: "analyses-jobs", label: "Geospatial Analyses & Jobs", level: 2 },
  { id: "analyses-catalog", label: "Analysis Catalog & Execution", level: 3 },
  { id: "jobs-assets", label: "Jobs, Progress & Assets", level: 3 },
  { id: "chats-reports", label: "Chats, Messages & Reports", level: 2 },
  { id: "chats-api", label: "Chats & Feedback", level: 3 },
  { id: "reports-api", label: "Reports & HTML Content", level: 3 },
  { id: "projects-rois-uploads", label: "Projects, ROIs, Uploads & Memories", level: 2 },
  { id: "projects-api", label: "Projects", level: 3 },
  { id: "rois-uploads-api", label: "ROI Geometries & Uploads", level: 3 },
  { id: "memories-api", label: "Saved Memories", level: 3 },
  { id: "knowledge-base-tasks", label: "Knowledge Base & Scheduled Tasks", level: 2 },
  { id: "kb-api", label: "Knowledge Base Documents, Groups & RAG", level: 3 },
  { id: "tasks-api", label: "Tasks & Manual Run Trigger", level: 3 },
  { id: "mcp-connector", label: "MCP Connector (JSON-RPC 2.0)", level: 2 },
];

const COPY_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15C9 12.1716 9 10.7574 9.87868 9.87868C10.7574 9 12.1716 9 15 9L16 9C18.8284 9 20.2426 9 21.1213 9.87868C22 10.7574 22 12.1716 22 15V16C22 18.8284 22 20.2426 21.1213 21.1213C20.2426 22 18.8284 22 16 22H15C12.1716 22 10.7574 22 9.87868 21.1213C9 20.2426 9 18.8284 9 16L9 15Z"/><path d="M16.9999 9C16.9975 6.04291 16.9528 4.51121 16.092 3.46243C15.9258 3.25989 15.7401 3.07418 15.5376 2.90796C14.4312 2 12.7875 2 9.5 2C6.21252 2 4.56878 2 3.46243 2.90796C3.25989 3.07418 3.07418 3.25989 2.90796 3.46243C2 4.56878 2 6.21252 2 9.5C2 12.7875 2 14.4312 2.90796 15.5376C3.07418 15.7401 3.25989 15.9258 3.46243 16.092C4.51121 16.9528 6.04291 16.9975 9 16.9999"/></svg>`;

function codeBlock(code: string, lang?: "bash" | "json"): string {
  const detectedLang = lang ?? (code.trim().startsWith("{") ? "json" : "bash");
  const isJson = detectedLang === "json";
  const badgeClass = isJson
    ? "border-blue-200 text-blue-700 dark:border-blue-800/60 dark:text-blue-300"
    : "border-emerald-200 text-emerald-700 dark:border-emerald-800/60 dark:text-emerald-300";
  const accentClass = isJson
    ? "border-l-blue-400/80 dark:border-l-blue-500/80"
    : "border-l-emerald-400/80 dark:border-l-emerald-500/80";
  const escaped = code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<div class="relative my-5"><div class="absolute right-2 top-2 flex items-center gap-1.5"><span class="pointer-events-none select-none rounded border bg-background/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider backdrop-blur-sm ${badgeClass}">${detectedLang}</span><button type="button" aria-label="Copy code" class="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground">${COPY_ICON_SVG}</button></div><pre class="overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 pr-20 text-[0.825rem] leading-6 text-foreground border-l-2 ${accentClass}"><code class="rounded border-border/60 font-mono text-foreground block border-0 bg-transparent p-0 text-[0.825rem] leading-6 language-${detectedLang}">${escaped}</code></pre></div>`;
}

function methodBadge(method: "GET" | "POST" | "PATCH" | "DELETE"): string {
  const styles: Record<string, string> = {
    GET: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    POST: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    PATCH: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    DELETE: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  };
  return `<span class="inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${styles[method]}">${method}</span>`;
}

export const API_DOCS_ARTICLE_HTML = `
  <p class="my-4 text-[0.95rem] leading-7 text-foreground/85 first:mt-0">
    Use this reference to connect a server-side integration to GeoRetina AI API v1 with a personal API key. API keys authenticate requests as the GeoRetina AI user who created the key, and are intended for backend jobs, automations, notebooks that stay private, and other trusted server-side workflows.
  </p>
  <p class="my-4 text-[0.95rem] leading-7 text-foreground/85">
    Production requests should target <code class="rounded border border-border/60 bg-muted/70 px-1.5 py-0.5 font-mono text-[0.825em] text-foreground">{{BASE_URL}}</code>.
  </p>
  <div class="my-5 rounded-r-md border-l-4 px-4 py-3 text-[0.925rem] leading-7 border-l-amber-400 bg-amber-50/60 text-amber-950 dark:border-l-amber-500 dark:bg-amber-950/30 dark:text-amber-100">
    Important: Treat API keys like passwords. Do not put them in browser code, mobile apps, public repositories, shared notebooks, logs, URLs, screenshots, or support tickets. Store keys in a server-side secret manager or environment variable.
  </div>

  <h2 id="quick-start" class="group/heading scroll-mt-24 border-b border-border/60 pb-3 pt-12 text-[1.4rem] font-semibold tracking-tight text-foreground first:pt-0">Quick Start</h2>
  <ol class="my-4 list-decimal space-y-1.5 pl-6 text-[0.95rem] text-foreground/85 marker:text-muted-foreground">
    <li class="leading-7">Open <strong>API Keys</strong> in GeoRetina AI.</li>
    <li class="leading-7">Select <strong>Create API Key</strong>.</li>
    <li class="leading-7">Give the key a recognizable name, optionally add an expiration date, and create it.</li>
    <li class="leading-7">Copy the key immediately. GeoRetina AI shows the raw key only once.</li>
    <li class="leading-7">Send the key as a Bearer token in the <code class="rounded border border-border/60 bg-muted/70 px-1.5 py-0.5 font-mono text-[0.825em] text-foreground">Authorization</code> header.</li>
  </ol>
  <p class="my-4 text-[0.95rem] leading-7 text-foreground/85">Bearer token format:</p>
  ${codeBlock(`curl "{{BASE_URL}}/auth/whoami" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Accept: application/json"

# List all 14 geospatial analysis pipelines
curl "{{BASE_URL}}/analyses/catalog" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY"

# Run an Urban Heat Island analysis for Tokyo
curl -X POST "{{BASE_URL}}/analyses" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"analysis_type":"urban_heat_island","location":"Tokyo","unit_system":"metric"}'`, "bash")}

  <div class="space-y-8 text-sm leading-6 text-foreground">
  <section class="space-y-3">
    <h2 id="endpoint-summary" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Endpoint Summary</h2>
    <div class="overflow-x-auto rounded-lg border border-border">
      <table class="w-full text-left text-xs">
        <thead class="bg-muted/70 border-b border-border">
          <tr>
            <th class="px-3 py-2 font-semibold">Method</th>
            <th class="px-3 py-2 font-semibold">Path</th>
            <th class="px-3 py-2 font-semibold">Required Scope</th>
            <th class="px-3 py-2 font-semibold">Description</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border font-mono">
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/health</td><td class="px-3 py-2 text-muted-foreground">Public</td><td class="px-3 py-2 font-sans text-muted-foreground">Service health &amp; runtime mode</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/capabilities</td><td class="px-3 py-2 text-muted-foreground">Public</td><td class="px-3 py-2 font-sans text-muted-foreground">Machine-readable endpoint &amp; engine manifest</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/auth/whoami</td><td class="px-3 py-2">Any valid key</td><td class="px-3 py-2 font-sans text-muted-foreground">Inspect authenticated user, tier, and key scopes</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/usage</td><td class="px-3 py-2">usage:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Monthly messages, analysis credits, storage &amp; plan limits</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/billing</td><td class="px-3 py-2">usage:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Billing mode, active tier, and credit packs</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/catalog</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Catalog of all 14 geospatial analysis engines</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/analyses</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List or execute geospatial analyses</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/{id}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Fetch analysis result, KPIs, table, and layer</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/{id}/progress</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Poll analysis job status &amp; progress percentage</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/jobs/{id}</td><td class="px-3 py-2">jobs:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Retrieve job status record by job ID</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/confirmation</td><td class="px-3 py-2">jobs:read / jobs:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Inspect or approve/reject pending job confirmation</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/confirmation/replacement</td><td class="px-3 py-2">jobs:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Replace a pending job with revised parameters</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/continuations</td><td class="px-3 py-2">jobs:read</td><td class="px-3 py-2 font-sans text-muted-foreground">List continuation or replacement jobs</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/{kind}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Download layer GeoJSON, stats CSV, report HTML, or metadata JSON</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/outputs/{outputId}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Fetch output manifest (plus /render, /files, /rasters, /figures/{figureId}/{format})</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/tables/{outputId}/rows</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Paginated table rows (plus /download CSV and /vectors/{outputId}/rows)</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/vector-render-access</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Vector render access, /vector-exports/{vectorExportId}/geojson, and POST /refresh-tile-urls</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/chats</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List, create, or delete chat sessions</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/start</td><td class="px-3 py-2">chats:write (+ analyses:write)</td><td class="px-3 py-2 font-sans text-muted-foreground">Create a chat and optionally run an initial analysis</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Fetch history, post follow-up analysis, or delete/truncate chat</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages/{messageId}/versions</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List or create message revision versions</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages/feedback</td><td class="px-3 py-2">chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Submit thumbs up/down feedback on a persisted message</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/turns</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Inspect turns, /{turnId}, /events-token, /cancel, /finalize/stream, and /api/v1/chat-turns/{requestId}</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("PATCH")}</td><td class="px-3 py-2">/api/v1/reports/{reportId}</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Fetch report metadata or toggle public/private share link</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/reports/{reportId}/content</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">Export standalone HTML or JSON report payload</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/projects</td><td class="px-3 py-2">projects:read / projects:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List or create workspace projects</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("PATCH")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/projects/{id}</td><td class="px-3 py-2">projects:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Update or delete a project (migrates chats to Personal Workspace)</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/roi-geometries</td><td class="px-3 py-2">roi:read / roi:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List or save GeoJSON ROI polygons (enforces plan area limit)</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/roi-geometries/{id}</td><td class="px-3 py-2">roi:read / roi:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Fetch or delete a saved ROI geometry</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/vectors/{id}</td><td class="px-3 py-2">vectors:read / vectors:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Inspect or delete a vector layer or ROI geometry</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/uploads</td><td class="px-3 py-2">vectors:read / vectors:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List/upload files, POST /uploads/grants, GET/DELETE /{uploadId}, /download, POST /finalize</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/memories</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Manage saved AI workspace memories (and DELETE /{memoryId})</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/knowledge-base/documents</td><td class="px-3 py-2">read / write</td><td class="px-3 py-2 font-sans text-muted-foreground">List or upload PDF/DOCX/TXT/MD/CSV/GeoJSON documents</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("PATCH")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/knowledge-base/documents/{id}</td><td class="px-3 py-2">read / write</td><td class="px-3 py-2 font-sans text-muted-foreground">Read full text, rename/move group, or delete document</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/knowledge-base/search</td><td class="px-3 py-2">read</td><td class="px-3 py-2 font-sans text-muted-foreground">Run lexical RAG retrieval across indexed documents</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/tasks</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">List tasks or create recurring cron schedules (Essentials+)</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/tasks/{id}/run</td><td class="px-3 py-2">analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">Execute a scheduled analysis immediately</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/mcp</td><td class="px-3 py-2">mcp</td><td class="px-3 py-2 font-sans text-muted-foreground">Model Context Protocol (JSON-RPC 2.0) tool server</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="space-y-4">
    <h2 id="common-conventions" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Common Conventions</h2>

    <h3 id="authentication" class="scroll-mt-20 text-base font-semibold">Authentication &amp; Scopes</h3>
    <p class="text-muted-foreground">
      All authenticated endpoints accept either a browser Supabase session cookie (with MFA AAL2 enforced when enrolled) or an API key via
      <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">Authorization: Bearer &lt;key&gt;</code>.
      Granular scopes include <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analyses:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analyses:write</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">jobs:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chats:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chats:write</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">projects:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">projects:write</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi:write</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vectors:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vectors:write</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">usage:read</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">mcp</code>, and opt-in global
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">write</code>.
    </p>

    <h3 id="error-shape" class="scroll-mt-20 text-base font-semibold">Standard Error Shape &amp; Rate Limits</h3>
    <p class="text-muted-foreground">
      All <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">/api/v1/*</code> routes return structured JSON errors and include
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Limit</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Remaining</code>, and
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Reset</code> headers.
    </p>
    ${codeBlock(`{
  "error": {
    "code": "QUOTA_EXCEEDED",
    "message": "Analysis credit quota exceeded (10/10).",
    "details": {}
  }
}`)}
  </section>

  <section class="space-y-4">
    <h2 id="system-endpoints" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">System, Auth &amp; Usage</h2>

    <h3 id="health-capabilities" class="scroll-mt-20 text-base font-semibold">Health, WhoAmI &amp; Capabilities</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/health"
curl -s "{{BASE_URL}}/capabilities"
curl -s "{{BASE_URL}}/auth/whoami" -H "Authorization: Bearer $GEORETINA_API_KEY"`)}

    <h3 id="usage-billing" class="scroll-mt-20 text-base font-semibold">Usage &amp; Billing</h3>
    <p class="text-muted-foreground">
      Returns real-time usage counters, storage backend mode, active subscription tier, and per-plan quotas (<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">maxAreaSqKm</code>, <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysisCreditsLimit</code>, <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">messagesLimit</code>).
    </p>
    ${codeBlock(`curl -s "{{BASE_URL}}/usage" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s "{{BASE_URL}}/billing" -H "Authorization: Bearer $GEORETINA_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="analyses-jobs" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Geospatial Analyses &amp; Jobs</h2>

    <h3 id="analyses-catalog" class="scroll-mt-20 text-base font-semibold">Analysis Catalog &amp; Execution</h3>
    <p class="text-muted-foreground">
      Valid <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysis_type</code> IDs:
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">lulc_dynamic_world</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">lulc_change</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">urban_heat_island</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">air_pollution</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">climate_risk</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">weather_forecast</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">forest_loss</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">remote_sensing_flood</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">physics_flood_exposure</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vegetation_monitoring</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">restoration_trajectory</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">wildfire_susceptibility</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">physical_risk_screening</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi_spatial_profile</code>.
    </p>
    ${codeBlock(`curl -s -X POST "{{BASE_URL}}/analyses" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "analysis_type": "remote_sensing_flood",
    "location": "Houston, Texas",
    "start_date": "2025-01-01",
    "end_date": "2025-12-31",
    "unit_system": "metric"
  }'`)}

    <h3 id="jobs-assets" class="scroll-mt-20 text-base font-semibold">Jobs, Progress &amp; Assets</h3>
    ${codeBlock(`# Poll analysis progress or fetch full job record
curl -s "{{BASE_URL}}/analyses/$JOB_ID/progress" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s "{{BASE_URL}}/jobs/$JOB_ID" -H "Authorization: Bearer $GEORETINA_API_KEY"

# Download artifacts (kind = geojson | csv | metadata)
curl -s "{{BASE_URL}}/analysis-assets/$JOB_ID/geojson" -H "Authorization: Bearer $GEORETINA_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="chats-reports" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Chats, Messages &amp; Reports</h2>

    <h3 id="chats-api" class="scroll-mt-20 text-base font-semibold">Chats &amp; Feedback</h3>
    <p class="text-muted-foreground">
      Start a chat session with <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">POST /api/v1/chats/start</code> (accepts
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">title</code>, <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">project_id</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">prompt</code>/<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">message</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysis_type</code>, <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">location</code>,
      and optional <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">geometry</code>).
    </p>
    ${codeBlock(`# Start a new chat and run an analysis
curl -s -X POST "{{BASE_URL}}/chats/start" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Kyoto Heat Screening",
    "prompt": "Analyze urban heat island in Kyoto",
    "analysis_type": "urban_heat_island",
    "location": "Kyoto"
  }'

# Post a follow-up message
curl -s -X POST "{{BASE_URL}}/chats/$CHAT_ID/messages" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Check vegetation NDVI in Kyoto", "analysis_type": "vegetation_monitoring", "location": "Kyoto"}'

# Submit feedback on a persisted assistant message
curl -s -X POST "{{BASE_URL}}/chats/$CHAT_ID/messages/feedback" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"messageId": "$MESSAGE_ID", "feedback": "up"}'`)}

    <h3 id="reports-api" class="scroll-mt-20 text-base font-semibold">Reports &amp; HTML Content</h3>
    ${codeBlock(`# Fetch report metadata & toggle public sharing
curl -s "{{BASE_URL}}/reports/$REPORT_ID" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s -X PATCH "{{BASE_URL}}/reports/$REPORT_ID" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"isPublic": true}'

# Export standalone HTML report
curl -s "{{BASE_URL}}/reports/$REPORT_ID/content?format=html" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" > report.html`)}
  </section>

  <section class="space-y-4">
    <h2 id="projects-rois-uploads" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Projects, ROIs, Uploads &amp; Memories</h2>

    <h3 id="projects-api" class="scroll-mt-20 text-base font-semibold">Projects</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/projects" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s -X POST "{{BASE_URL}}/projects" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "Yangtze Basin Watch", "description": "Seasonal flood & vegetation monitoring"}'`)}

    <h3 id="rois-uploads-api" class="scroll-mt-20 text-base font-semibold">ROI Geometries &amp; Uploads</h3>
    ${codeBlock(`# Save a reusable GeoJSON Polygon ROI (enforces plan maxAreaSqKm)
curl -s -X POST "{{BASE_URL}}/roi-geometries" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Sample Study Site",
    "source": "api",
    "geometry": {
      "type": "Polygon",
      "coordinates": [[[139.70,35.65],[139.76,35.65],[139.76,35.70],[139.70,35.70],[139.70,35.65]]]
    }
  }'

# Upload a GeoJSON or CSV dataset
curl -s -X POST "{{BASE_URL}}/uploads" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -F "file=@study_area.geojson"`)}

    <h3 id="memories-api" class="scroll-mt-20 text-base font-semibold">Saved Memories</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/memories" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s -X POST "{{BASE_URL}}/memories" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"content": "Prefer metric units and Sentinel-2 summer composites."}'`)}
  </section>

  <section class="space-y-4">
    <h2 id="knowledge-base-tasks" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">Knowledge Base &amp; Scheduled Tasks</h2>

    <h3 id="kb-api" class="scroll-mt-20 text-base font-semibold">Knowledge Base Documents, Groups &amp; RAG</h3>
    <p class="text-muted-foreground">
      Requires <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">read</code> for listing/preview/search and
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">write</code> for uploading, renaming, moving, or deleting documents.
    </p>
    ${codeBlock(`# Upload a PDF, DOCX, TXT, MD, CSV, or GeoJSON file
curl -s -X POST "{{ORIGIN}}/api/knowledge-base/documents" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -F "file=@environmental_report.pdf"

# Run RAG retrieval with citations
curl -s -X POST "{{ORIGIN}}/api/knowledge-base/search" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"query": "floodplain zoning threshold", "limit": 5}'

# Read full document text or rename/move group
curl -s "{{ORIGIN}}/api/knowledge-base/documents/$DOC_ID" -H "Authorization: Bearer $GEORETINA_API_KEY"
curl -s -X PATCH "{{ORIGIN}}/api/knowledge-base/documents/$DOC_ID" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "2026 Floodplain Baseline.pdf", "groupId": null}'`)}

    <h3 id="tasks-api" class="scroll-mt-20 text-base font-semibold">Tasks &amp; Manual Run Trigger</h3>
    ${codeBlock(`# Create a weekly recurring analysis schedule (Essentials / Pro / Enterprise)
curl -s -X POST "{{ORIGIN}}/api/tasks" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Weekly Kyoto UHI Monitor",
    "location": "Kyoto",
    "analysisType": "urban_heat_island",
    "cronExpression": "0 9 * * 1",
    "prompt": "Track surface urban heat island intensity across Kyoto.",
    "kind": "schedule"
  }'

# Execute a task immediately
curl -s -X POST "{{ORIGIN}}/api/tasks/$TASK_ID/run" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="mcp-connector" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">MCP Connector (JSON-RPC 2.0)</h2>
    <p class="text-muted-foreground">
      Connect Claude Desktop, Cursor, or custom AI agents directly to GeoRetina AI via the Model Context Protocol endpoint at
      <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{{ORIGIN}}/api/mcp</code>
      using an API key with the <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">mcp</code> scope.
      Exposed tools: <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_list_analyses</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_geocode</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_run_analysis</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_search_knowledge_base</code>,
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_list_projects</code>, and
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">georetina_get_report</code>.
    </p>
    ${codeBlock(`# Discover MCP manifest
curl -s "{{ORIGIN}}/api/mcp"

# Invoke georetina_run_analysis via JSON-RPC 2.0
curl -s -X POST "{{ORIGIN}}/api/mcp" \\
  -H "Authorization: Bearer $GEORETINA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "georetina_run_analysis",
      "arguments": {
        "analysis_type": "vegetation_monitoring",
        "location": "Yellowstone"
      }
    }
  }'`)}
  </section>
  </div>
`;
