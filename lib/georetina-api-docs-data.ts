// Chat2Geo API v1 & MCP Connector Reference — 100% aligned with implemented server routes

export interface ApiDocTocItem {
  id: string;
  label: string;
  level: 2 | 3;
}

export const API_DOCS_BASE_URL = "/api/v1";
export const API_DOCS_LAST_UPDATED_ISO = "2026-12-04";

export const API_DOCS_TOC: ApiDocTocItem[] = [
  { id: "quick-start", label: "快速开始", level: 2 },
  { id: "endpoint-summary", label: "端点总览", level: 2 },
  { id: "common-conventions", label: "通用约定", level: 2 },
  { id: "authentication", label: "身份认证与权限范围", level: 3 },
  { id: "error-shape", label: "标准错误格式与限流", level: 3 },
  { id: "system-endpoints", label: "系统、认证与用量", level: 2 },
  { id: "health-capabilities", label: "健康检查、WhoAmI 与能力清单", level: 3 },
  { id: "usage-billing", label: "用量与计费", level: 3 },
  { id: "analyses-jobs", label: "地理空间分析与任务", level: 2 },
  { id: "analyses-catalog", label: "分析目录与执行", level: 3 },
  { id: "jobs-assets", label: "任务、进度与结果资产", level: 3 },
  { id: "chats-reports", label: "对话、消息与报告", level: 2 },
  { id: "chats-api", label: "对话与反馈", level: 3 },
  { id: "reports-api", label: "报告与 HTML 内容", level: 3 },
  { id: "projects-rois-uploads", label: "项目、ROI、文件上传与记忆", level: 2 },
  { id: "projects-api", label: "项目", level: 3 },
  { id: "rois-uploads-api", label: "研究区（ROI）几何与上传", level: 3 },
  { id: "memories-api", label: "已保存记忆", level: 3 },
  { id: "knowledge-base-tasks", label: "知识库与定时任务", level: 2 },
  { id: "kb-api", label: "知识库文档、分组与 RAG 检索", level: 3 },
  { id: "tasks-api", label: "定时任务与手动触发", level: 3 },
  { id: "mcp-connector", label: "MCP 连接器（JSON-RPC 2.0）", level: 2 },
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
  return `<div class="relative my-5"><div class="absolute right-2 top-2 flex items-center gap-1.5"><span class="pointer-events-none select-none rounded border bg-background/80 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider backdrop-blur-sm ${badgeClass}">${detectedLang}</span><button type="button" aria-label="复制代码" class="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground">${COPY_ICON_SVG}</button></div><pre class="overflow-x-auto rounded-lg border border-border bg-muted/50 p-4 pr-20 text-[0.825rem] leading-6 text-foreground border-l-2 ${accentClass}"><code class="rounded border-border/60 font-mono text-foreground block border-0 bg-transparent p-0 text-[0.825rem] leading-6 language-${detectedLang}">${escaped}</code></pre></div>`;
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
    使用本参考文档，通过个人 API 密钥将服务端应用接入 Chat2Geo API v1。API 密钥以创建该密钥的 Chat2Geo 用户身份对请求进行鉴权，适用于后端作业、自动化流水线、私有 Notebook 及其他受信任的服务端工作流。
  </p>
  <p class="my-4 text-[0.95rem] leading-7 text-foreground/85">
    生产环境请求请发送至 <code class="rounded border border-border/60 bg-muted/70 px-1.5 py-0.5 font-mono text-[0.825em] text-foreground">{{BASE_URL}}</code>。
  </p>
  <div class="my-5 rounded-r-md border-l-4 px-4 py-3 text-[0.925rem] leading-7 border-l-amber-400 bg-amber-50/60 text-amber-950 dark:border-l-amber-500 dark:bg-amber-950/30 dark:text-amber-100">
    重要提示：请像保管密码一样妥善保管 API 密钥。切勿将其写入浏览器端代码、移动应用、公开代码仓库、共享 Notebook、日志、URL、截图或工单中，请存储在服务端密钥管理系统或环境变量内。
  </div>

  <h2 id="quick-start" class="group/heading scroll-mt-24 border-b border-border/60 pb-3 pt-12 text-[1.4rem] font-semibold tracking-tight text-foreground first:pt-0">快速开始</h2>
  <ol class="my-4 list-decimal space-y-1.5 pl-6 text-[0.95rem] text-foreground/85 marker:text-muted-foreground">
    <li class="leading-7">在 Chat2Geo 中打开 <strong>API 密钥</strong> 页面。</li>
    <li class="leading-7">点击 <strong>创建 API 密钥</strong>。</li>
    <li class="leading-7">填写易于辨识的密钥名称，按需设置过期时间并生成密钥。</li>
    <li class="leading-7">立即复制并保存密钥；Chat2Geo 仅在创建时完整展示一次原始密钥。</li>
    <li class="leading-7">在请求头 <code class="rounded border border-border/60 bg-muted/70 px-1.5 py-0.5 font-mono text-[0.825em] text-foreground">Authorization</code> 中以 Bearer Token 形式携带该密钥。</li>
  </ol>
  <p class="my-4 text-[0.95rem] leading-7 text-foreground/85">Bearer Token 调用示例：</p>
  ${codeBlock(`curl "{{BASE_URL}}/auth/whoami" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Accept: application/json"

# 获取全部 14 项地理空间分析流程目录
curl "{{BASE_URL}}/analyses/catalog" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY"

# 对东京执行城市热岛效应分析
curl -X POST "{{BASE_URL}}/analyses" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"analysis_type":"urban_heat_island","location":"Tokyo","unit_system":"metric"}'`, "bash")}

  <div class="space-y-8 text-sm leading-6 text-foreground">
  <section class="space-y-3">
    <h2 id="endpoint-summary" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">端点总览</h2>
    <div class="overflow-x-auto rounded-lg border border-border">
      <table class="w-full text-left text-xs">
        <thead class="bg-muted/70 border-b border-border">
          <tr>
            <th class="px-3 py-2 font-semibold">方法</th>
            <th class="px-3 py-2 font-semibold">路径</th>
            <th class="px-3 py-2 font-semibold">所需权限范围</th>
            <th class="px-3 py-2 font-semibold">说明</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-border font-mono">
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/health</td><td class="px-3 py-2 text-muted-foreground">公开</td><td class="px-3 py-2 font-sans text-muted-foreground">服务健康状态与运行模式</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/capabilities</td><td class="px-3 py-2 text-muted-foreground">公开</td><td class="px-3 py-2 font-sans text-muted-foreground">机器可读的端点与分析引擎清单</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/auth/whoami</td><td class="px-3 py-2">任意有效密钥</td><td class="px-3 py-2 font-sans text-muted-foreground">查看当前鉴权用户、套餐等级与密钥权限范围</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/usage</td><td class="px-3 py-2">usage:read</td><td class="px-3 py-2 font-sans text-muted-foreground">月度消息数、分析积分、存储用量与套餐限额</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/billing</td><td class="px-3 py-2">usage:read</td><td class="px-3 py-2 font-sans text-muted-foreground">计费模式、当前套餐与可购积分包</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/catalog</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">获取全部 14 项地理空间分析引擎目录</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/analyses</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查询历史分析列表或发起新的地理空间分析</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/{id}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">获取分析结果、关键指标、统计表与图层</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analyses/{id}/progress</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">轮询分析任务状态与执行进度百分比</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/jobs/{id}</td><td class="px-3 py-2">jobs:read</td><td class="px-3 py-2 font-sans text-muted-foreground">按任务 ID 查询任务状态记录</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/confirmation</td><td class="px-3 py-2">jobs:read / jobs:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查看或批准/拒绝待确认任务</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/confirmation/replacement</td><td class="px-3 py-2">jobs:write</td><td class="px-3 py-2 font-sans text-muted-foreground">使用调整后的参数替换待确认任务</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/jobs/{jobId}/continuations</td><td class="px-3 py-2">jobs:read</td><td class="px-3 py-2 font-sans text-muted-foreground">列出续接任务或替换任务</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/{kind}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">下载图层 GeoJSON、统计 CSV、报告 HTML 或元数据 JSON</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/outputs/{outputId}</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">获取输出清单（及 /render、/files、/rasters、/figures/{figureId}/{format}）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/tables/{outputId}/rows</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">分页查询数据表行记录（及 /download CSV 与 /vectors/{outputId}/rows）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/analysis-assets/{jobId}/vector-render-access</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">矢量渲染访问、/vector-exports/{vectorExportId}/geojson 及 POST /refresh-tile-urls</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/chats</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查询、创建或删除对话会话</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/start</td><td class="px-3 py-2">chats:write (+ analyses:write)</td><td class="px-3 py-2 font-sans text-muted-foreground">创建新对话并可选触发首次空间分析</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">获取消息记录、发送追问分析，或删除/截断对话</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages/{messageId}/versions</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">列出或创建消息修订版本</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/messages/feedback</td><td class="px-3 py-2">chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">对已保存的助手消息提交点赞/点踩反馈</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/chats/{chatId}/turns</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查看对话轮次、/{turnId}、/events-token、/cancel、/finalize/stream 及 /api/v1/chat-turns/{requestId}</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("PATCH")}</td><td class="px-3 py-2">/api/v1/reports/{reportId}</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">获取报告元数据或切换公开/私有分享链接</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")}</td><td class="px-3 py-2">/api/v1/reports/{reportId}/content</td><td class="px-3 py-2">analyses:read</td><td class="px-3 py-2 font-sans text-muted-foreground">导出独立 HTML 或 JSON 格式的报告内容</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/projects</td><td class="px-3 py-2">projects:read / projects:write</td><td class="px-3 py-2 font-sans text-muted-foreground">列出或创建工作区项目</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("PATCH")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/projects/{id}</td><td class="px-3 py-2">projects:write</td><td class="px-3 py-2 font-sans text-muted-foreground">更新或删除项目（关联对话将迁移至个人工作区）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/roi-geometries</td><td class="px-3 py-2">roi:read / roi:write</td><td class="px-3 py-2 font-sans text-muted-foreground">列出或保存 GeoJSON 研究区（ROI）多边形（受套餐面积上限约束）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/roi-geometries/{id}</td><td class="px-3 py-2">roi:read / roi:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查询或删除已保存的研究区（ROI）几何</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/vectors/{id}</td><td class="px-3 py-2">vectors:read / vectors:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查看或删除矢量图层或研究区（ROI）几何</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/v1/uploads</td><td class="px-3 py-2">vectors:read / vectors:write</td><td class="px-3 py-2 font-sans text-muted-foreground">查询/上传文件、POST /uploads/grants、GET/DELETE /{uploadId}、/download、POST /finalize</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/v1/memories</td><td class="px-3 py-2">chats:read / chats:write</td><td class="px-3 py-2 font-sans text-muted-foreground">管理已保存的 AI 工作区记忆（含 DELETE /{memoryId}）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/knowledge-base/documents</td><td class="px-3 py-2">read / write</td><td class="px-3 py-2 font-sans text-muted-foreground">列出或上传 PDF/DOCX/TXT/MD/CSV/GeoJSON 文档</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("PATCH")} / ${methodBadge("DELETE")}</td><td class="px-3 py-2">/api/knowledge-base/documents/{id}</td><td class="px-3 py-2">read / write</td><td class="px-3 py-2 font-sans text-muted-foreground">读取文档全文、重命名/移动分组或删除文档</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/knowledge-base/search</td><td class="px-3 py-2">read</td><td class="px-3 py-2 font-sans text-muted-foreground">在已索引的知识库文档中执行 RAG 关键词检索</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/tasks</td><td class="px-3 py-2">analyses:read / analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">列出定时任务或创建周期性 Cron 计划（Essentials 及以上套餐）</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("POST")}</td><td class="px-3 py-2">/api/tasks/{id}/run</td><td class="px-3 py-2">analyses:write</td><td class="px-3 py-2 font-sans text-muted-foreground">立即手动执行一次定时分析任务</td></tr>
          <tr><td class="px-3 py-2">${methodBadge("GET")} / ${methodBadge("POST")}</td><td class="px-3 py-2">/api/mcp</td><td class="px-3 py-2">mcp</td><td class="px-3 py-2 font-sans text-muted-foreground">Model Context Protocol（JSON-RPC 2.0）工具服务端点</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="space-y-4">
    <h2 id="common-conventions" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">通用约定</h2>

    <h3 id="authentication" class="scroll-mt-20 text-base font-semibold">身份认证与权限范围</h3>
    <p class="text-muted-foreground">
      所有需要鉴权的端点均支持浏览器 Supabase 会话 Cookie（若启用 MFA 则强制要求 AAL2）或通过
      <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">Authorization: Bearer &lt;key&gt;</code>
      传递 API 密钥。细粒度权限范围包括 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analyses:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analyses:write</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">jobs:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chats:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chats:write</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">projects:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">projects:write</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi:write</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vectors:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vectors:write</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">usage:read</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">mcp</code>，以及按需开启的全局写入权限
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">write</code>。
    </p>

    <h3 id="error-shape" class="scroll-mt-20 text-base font-semibold">标准错误格式与限流</h3>
    <p class="text-muted-foreground">
      所有 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">/api/v1/*</code> 接口均返回结构化 JSON 错误对象，并在响应头中附带
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Limit</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Remaining</code> 与
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">X-RateLimit-Reset</code>。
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
    <h2 id="system-endpoints" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">系统、认证与用量</h2>

    <h3 id="health-capabilities" class="scroll-mt-20 text-base font-semibold">健康检查、WhoAmI 与能力清单</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/health"
curl -s "{{BASE_URL}}/capabilities"
curl -s "{{BASE_URL}}/auth/whoami" -H "Authorization: Bearer $CHAT2GEO_API_KEY"`)}

    <h3 id="usage-billing" class="scroll-mt-20 text-base font-semibold">用量与计费</h3>
    <p class="text-muted-foreground">
      返回实时用量统计、存储后端模式、当前订阅套餐及套餐配额（<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">maxAreaSqKm</code>、<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysisCreditsLimit</code>、<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">messagesLimit</code>）。
    </p>
    ${codeBlock(`curl -s "{{BASE_URL}}/usage" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s "{{BASE_URL}}/billing" -H "Authorization: Bearer $CHAT2GEO_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="analyses-jobs" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">地理空间分析与任务</h2>

    <h3 id="analyses-catalog" class="scroll-mt-20 text-base font-semibold">分析目录与执行</h3>
    <p class="text-muted-foreground">
      可用的 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysis_type</code> 标识：
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">lulc_dynamic_world</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">lulc_change</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">urban_heat_island</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">air_pollution</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">climate_risk</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">weather_forecast</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">forest_loss</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">remote_sensing_flood</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">physics_flood_exposure</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">vegetation_monitoring</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">restoration_trajectory</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">wildfire_susceptibility</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">physical_risk_screening</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">roi_spatial_profile</code>。
    </p>
    ${codeBlock(`curl -s -X POST "{{BASE_URL}}/analyses" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "analysis_type": "remote_sensing_flood",
    "location": "Houston, Texas",
    "start_date": "2025-01-01",
    "end_date": "2025-12-31",
    "unit_system": "metric"
  }'`)}

    <h3 id="jobs-assets" class="scroll-mt-20 text-base font-semibold">任务、进度与结果资产</h3>
    ${codeBlock(`# 轮询分析进度或查询完整任务记录
curl -s "{{BASE_URL}}/analyses/$JOB_ID/progress" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s "{{BASE_URL}}/jobs/$JOB_ID" -H "Authorization: Bearer $CHAT2GEO_API_KEY"

# 下载分析结果资产（kind = geojson | csv | metadata）
curl -s "{{BASE_URL}}/analysis-assets/$JOB_ID/geojson" -H "Authorization: Bearer $CHAT2GEO_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="chats-reports" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">对话、消息与报告</h2>

    <h3 id="chats-api" class="scroll-mt-20 text-base font-semibold">对话与反馈</h3>
    <p class="text-muted-foreground">
      使用 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">POST /api/v1/chats/start</code> 创建新对话（支持参数：
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">title</code>、<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">project_id</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">prompt</code>/<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">message</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">analysis_type</code>、<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">location</code>，
      以及可选的 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">geometry</code>）。
    </p>
    ${codeBlock(`# 创建新对话并执行首次分析
curl -s -X POST "{{BASE_URL}}/chats/start" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Kyoto Heat Screening",
    "prompt": "Analyze urban heat island in Kyoto",
    "analysis_type": "urban_heat_island",
    "location": "Kyoto"
  }'

# 发送追问消息
curl -s -X POST "{{BASE_URL}}/chats/$CHAT_ID/messages" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"message": "Check vegetation NDVI in Kyoto", "analysis_type": "vegetation_monitoring", "location": "Kyoto"}'

# 对已保存的助手消息提交反馈
curl -s -X POST "{{BASE_URL}}/chats/$CHAT_ID/messages/feedback" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"messageId": "$MESSAGE_ID", "feedback": "up"}'`)}

    <h3 id="reports-api" class="scroll-mt-20 text-base font-semibold">报告与 HTML 内容</h3>
    ${codeBlock(`# 获取报告元数据并切换公开分享状态
curl -s "{{BASE_URL}}/reports/$REPORT_ID" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s -X PATCH "{{BASE_URL}}/reports/$REPORT_ID" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"isPublic": true}'

# 导出独立 HTML 格式报告
curl -s "{{BASE_URL}}/reports/$REPORT_ID/content?format=html" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" > report.html`)}
  </section>

  <section class="space-y-4">
    <h2 id="projects-rois-uploads" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">项目、ROI、文件上传与记忆</h2>

    <h3 id="projects-api" class="scroll-mt-20 text-base font-semibold">项目</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/projects" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s -X POST "{{BASE_URL}}/projects" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "Yangtze Basin Watch", "description": "Seasonal flood & vegetation monitoring"}'`)}

    <h3 id="rois-uploads-api" class="scroll-mt-20 text-base font-semibold">研究区（ROI）几何与上传</h3>
    ${codeBlock(`# 保存可复用的 GeoJSON 多边形研究区（受套餐 maxAreaSqKm 限制）
curl -s -X POST "{{BASE_URL}}/roi-geometries" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "Sample Study Site",
    "source": "api",
    "geometry": {
      "type": "Polygon",
      "coordinates": [[[139.70,35.65],[139.76,35.65],[139.76,35.70],[139.70,35.70],[139.70,35.65]]]
    }
  }'

# 上传 GeoJSON 或 CSV 数据集
curl -s -X POST "{{BASE_URL}}/uploads" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -F "file=@study_area.geojson"`)}

    <h3 id="memories-api" class="scroll-mt-20 text-base font-semibold">已保存记忆</h3>
    ${codeBlock(`curl -s "{{BASE_URL}}/memories" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s -X POST "{{BASE_URL}}/memories" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"content": "Prefer metric units and Sentinel-2 summer composites."}'`)}
  </section>

  <section class="space-y-4">
    <h2 id="knowledge-base-tasks" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">知识库与定时任务</h2>

    <h3 id="kb-api" class="scroll-mt-20 text-base font-semibold">知识库文档、分组与 RAG 检索</h3>
    <p class="text-muted-foreground">
      查询列表、预览与检索需要 <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">read</code> 权限；上传、重命名、移动分组或删除文档需要
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">write</code> 权限。
    </p>
    ${codeBlock(`# 上传 PDF、DOCX、TXT、MD、CSV 或 GeoJSON 文件
curl -s -X POST "{{ORIGIN}}/api/knowledge-base/documents" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -F "file=@environmental_report.pdf"

# 执行带引用片段的 RAG 检索
curl -s -X POST "{{ORIGIN}}/api/knowledge-base/search" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"query": "floodplain zoning threshold", "limit": 5}'

# 读取文档全文或重命名/调整分组
curl -s "{{ORIGIN}}/api/knowledge-base/documents/$DOC_ID" -H "Authorization: Bearer $CHAT2GEO_API_KEY"
curl -s -X PATCH "{{ORIGIN}}/api/knowledge-base/documents/$DOC_ID" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"name": "2026 Floodplain Baseline.pdf", "groupId": null}'`)}

    <h3 id="tasks-api" class="scroll-mt-20 text-base font-semibold">定时任务与手动触发</h3>
    ${codeBlock(`# 创建每周周期性分析计划（Essentials / Pro / Enterprise）
curl -s -X POST "{{ORIGIN}}/api/tasks" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "title": "Weekly Kyoto UHI Monitor",
    "location": "Kyoto",
    "analysisType": "urban_heat_island",
    "cronExpression": "0 9 * * 1",
    "prompt": "Track surface urban heat island intensity across Kyoto.",
    "kind": "schedule"
  }'

# 立即执行定时任务
curl -s -X POST "{{ORIGIN}}/api/tasks/$TASK_ID/run" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY"`)}
  </section>

  <section class="space-y-4">
    <h2 id="mcp-connector" class="scroll-mt-20 border-b border-border pb-2 text-xl font-bold tracking-tight">MCP 连接器（JSON-RPC 2.0）</h2>
    <p class="text-muted-foreground">
      使用具备 <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">mcp</code> 权限的 API 密钥，通过位于
      <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{{ORIGIN}}/api/mcp</code>
      的 Model Context Protocol 端点，将 Claude Desktop、Cursor 或自定义 AI 智能体直接接入 Chat2Geo。
      开放工具包括：<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_list_analyses</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_geocode</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_run_analysis</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_search_knowledge_base</code>、
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_list_projects</code> 与
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">chat2geo_get_report</code>。
    </p>
    ${codeBlock(`# 获取 MCP 清单信息
curl -s "{{ORIGIN}}/api/mcp"

# 通过 JSON-RPC 2.0 调用 chat2geo_run_analysis 工具
curl -s -X POST "{{ORIGIN}}/api/mcp" \\
  -H "Authorization: Bearer $CHAT2GEO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "chat2geo_run_analysis",
      "arguments": {
        "analysis_type": "vegetation_monitoring",
        "location": "Yellowstone"
      }
    }
  }'`)}
  </section>
  </div>
`;
