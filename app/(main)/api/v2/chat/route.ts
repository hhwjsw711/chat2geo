import crypto from "crypto";
import { generateText } from "ai";
import { resolveRequestContext } from "@/lib/backend/auth";
import {
  addChatLayer,
  addChatReport,
  appendChatMessage,
  createAnalysisJob,
  createRoiGeometry,
  getChatSession,
  getUsageSummary,
  incrementUsage,
  listMemories,
  listRoiGeometries,
  searchKnowledgeBaseLocal,
  updateAnalysisJob,
  upsertChatSession,
} from "@/lib/backend/store";
import { getConfiguredLlmModel } from "@/lib/ai/provider";
import {
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";
import { composeGeoRetinaReport } from "@/lib/geospatial/report-composer";
import { formatClockNow } from "@/lib/utils/date-format";
import type {
  AgentPlanStep,
  RichChatMessage,
  ToolProgressItem,
} from "@/stores/use-chat-analysis-store";

export const maxDuration = 60;

interface AttachedFileSummary {
  name: string;
  type?: string;
  kind?: string;
  sizeBytes?: number;
  preview?: string;
  previewText?: string;
}

interface ChatV2RequestBody {
  chatId?: string;
  projectId?: string;
  projectName?: string;
  prompt: string;
  selectedRoiName?: string;
  selectedRoiGeometry?: GeoJSON.Geometry;
  useSavedMemory?: boolean;
  agentMode?: "core" | "super";
  unitSystem?: "metric" | "imperial";
  attachedFiles?: AttachedFileSummary[];
  attachments?: AttachedFileSummary[];
}

function detectAnalysisType(prompt: string): AnalysisTypeId {
  const p = prompt.toLowerCase();
  if (/weather\s*forecast|7[- ]?day|14[- ]?day|next\s+week.*weather|tomorrow.*weather|天气预报|未来.*天气|降雨预报/.test(p)) {
    return "weather_forecast";
  }
  if (/wildfire|bushfire|fire\s*risk|fire\s*suscept|fuel\s*dry|firms|野火|山火|火险|林火/.test(p)) {
    return "wildfire_susceptibility";
  }
  if (/deforest|forest\s*loss|tree\s*cover\s*loss|hansen|logging|毁林|森林砍伐|森林损失|林地减少/.test(p)) {
    return "forest_loss";
  }
  if (/restoration|reforest|greening|trajectory|recovery\s*trend|生态恢复|退化|植被恢复|绿化趋势/.test(p)) {
    return "restoration_trajectory";
  }
  if (/flood\s*depth|flood\s*exposure|physics\s*flood|hand\s*model|asset\s*exposure|洪涝暴露|洪水淹没深度|洪水风险暴露/.test(p)) {
    return "physics_flood_exposure";
  }
  if (/remote\s*sensing\s*flood|flood\s*extent|surface\s*water|inundation|floodplain|洪水范围|地表水|洪涝|淹没/.test(p)) {
    return "remote_sensing_flood";
  }
  if (/vegetation|ndvi|ndmi|evi|canopy\s*health|crop\s*health|foliar|植被监测|植被健康|长势|冠层/.test(p)) {
    return "vegetation_monitoring";
  }
  if (/physical\s*risk|multi[- ]?hazard|tcfd|asset\s*risk\s*screen|物理风险|综合灾害|多灾种/.test(p)) {
    return "physical_risk_screening";
  }
  if (/urban\s*heat|\buhi\b|temperature|thermal|heatwave|heat\s*island|\blst\b|热岛|高温|地表温度/.test(p)) {
    return "urban_heat_island";
  }
  if (/air\s*quality|pollution|pm2\.?5|pm10|\baqi\b|\bno2\b|ozone|smog|tropomi|空气|污染|雾霾/.test(p)) {
    return "air_pollution";
  }
  if (/climate|precip|rain|storm|wind|drought|hazard|气候|降雨|降水|风暴|干旱/.test(p)) {
    return "climate_risk";
  }
  if (/change|expand|urbaniz|transition|vs\.?\s*20\d{2}|变化|扩张|对比|演变/.test(p)) {
    return "lulc_change";
  }
  if (/footprint|perimeter|area\s+of|profile|boundary|面积|周长|边界/.test(p)) {
    return "roi_spatial_profile";
  }
  return "lulc_dynamic_world";
}

function extractLocationFromPrompt(prompt: string): string | undefined {
  // Check explicit coordinate pair first (e.g. "40.7825, -73.966")
  const coordMatch = prompt.match(/\b(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})\b/);
  if (coordMatch) {
    return `${coordMatch[1]}, ${coordMatch[2]}`;
  }

  // Check explicit known multi-word or Chinese places
  const knownPatterns: Array<[RegExp, string]> = [
    [/central\s+park/i, "Central Park, New York"],
    [/quer[êe]ncia/i, "Querência, Mato Grosso, Brazil"],
    [/amazon|亚马逊/i, "Manaus, Amazonas, Brazil"],
    [/new\s+york(?:\s+city)?|\bnyc\b/i, "New York City"],
    [/san\s+francisco|旧金山/i, "San Francisco"],
    [/los\s+angeles|洛杉矶/i, "Los Angeles"],
    [/北京|beijing/i, "Beijing"],
    [/上海|shanghai/i, "Shanghai"],
    [/深圳|shenzhen/i, "Shenzhen"],
    [/广州|guangzhou/i, "Guangzhou"],
    [/杭州|hangzhou/i, "Hangzhou"],
    [/成都|chengdu/i, "Chengdu"],
    [/武汉|wuhan/i, "Wuhan"],
    [/香港|hong\s+kong/i, "Hong Kong"],
    [/东京|tokyo/i, "Tokyo"],
    [/新加坡|singapore/i, "Singapore"],
    [/伦敦|london/i, "London"],
    [/巴黎|paris/i, "Paris"],
    [/悉尼|sydney/i, "Sydney"],
    [/渥太华|ottawa/i, "Ottawa"],
    [/多伦多|toronto/i, "Toronto"],
    [/温哥华|vancouver/i, "Vancouver"],
  ];
  for (const [re, canonical] of knownPatterns) {
    if (re.test(prompt)) return canonical;
  }

  // Generic English preposition extraction: "in <Place>", "for <Place>", "around <Place>", "over <Place>"
  const match = prompt.match(
    /(?:\bin\b|\bfor\b|\baround\b|\bover\b|\bof\b)\s+([A-Z][a-zA-Z\-']+(?:\s+[A-Z][a-zA-Z\-']+){0,3}(?:,\s*[A-Z][a-zA-Z\s]+)?)/
  );
  if (match && match[1]) {
    const candidate = match[1]
      .replace(
        /\b(Summer|Winter|Spring|Fall|Autumn|January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
        ""
      )
      .trim()
      .replace(/[,.;!?]+$/, "");
    if (candidate.length >= 3) return candidate;
  }

  return undefined;
}

function extractDateRange(prompt: string): {
  startDate?: string;
  endDate?: string;
  startDate2?: string;
  endDate2?: string;
} {
  const isoRange = prompt.match(
    /(20\d{2}-\d{2}-\d{2})\s*(?:to|–|-|~|至)\s*(20\d{2}-\d{2}-\d{2})/i
  );
  if (isoRange) {
    return { startDate: isoRange[1], endDate: isoRange[2] };
  }

  // Match two distinct years (e.g., "2019 to 2024" or "2020 vs 2026")
  const allYears = Array.from(prompt.matchAll(/\b(20(?:1[5-9]|2[0-9]))\b/g)).map(
    (m) => m[1]
  );
  const uniqueYears = Array.from(new Set(allYears)).sort();
  if (uniqueYears.length >= 2) {
    const y1 = uniqueYears[0];
    const y2 = uniqueYears[uniqueYears.length - 1];
    return {
      startDate: `${y1}-06-01`,
      endDate: `${y2}-08-31`,
      startDate2: `${y2}-06-01`,
      endDate2: `${y2}-08-31`,
    };
  }

  if (uniqueYears.length === 1) {
    const y = uniqueYears[0];
    if (/summer|夏季|夏天/i.test(prompt)) {
      return { startDate: `${y}-06-01`, endDate: `${y}-08-31` };
    }
    if (/winter|冬季|冬天/i.test(prompt)) {
      return { startDate: `${y}-01-01`, endDate: `${y}-02-28` };
    }
    if (/spring|春季/i.test(prompt)) {
      return { startDate: `${y}-03-01`, endDate: `${y}-05-31` };
    }
    if (/autumn|fall|秋季/i.test(prompt)) {
      return { startDate: `${y}-09-01`, endDate: `${y}-11-30` };
    }
    return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
  }

  return {};
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return new Response(JSON.stringify({ error: "Unauthenticated" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  let body: ChatV2RequestBody;
  try {
    body = (await request.json()) as ChatV2RequestBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const prompt = (body.prompt || "").trim();
  if (!prompt) {
    return new Response(JSON.stringify({ error: "Prompt is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Server-side usage quota check (enforce for non-ADMIN users)
  if (ctx.role !== "ADMIN") {
    const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
      licenseStart: ctx.licenseStart,
      licenseEnd: ctx.licenseEnd,
    });
    if (usage.messagesLimit > 0 && usage.messagesUsed >= usage.messagesLimit) {
      return new Response(
        JSON.stringify({
          error: `Monthly message quota reached (${usage.messagesUsed}/${usage.messagesLimit}). Upgrade your plan or wait for the next billing cycle.`,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  const chatId = body.chatId || crypto.randomUUID();
  const timestamp = formatClockNow();
  const startMs = Date.now();

  const existingSession = getChatSession(ctx.userId, chatId);
  const sessionTitle =
    existingSession?.title && existingSession.messages.length > 0
      ? existingSession.title
      : prompt.length > 52
      ? `${prompt.slice(0, 49).trim()}...`
      : prompt;

  upsertChatSession(ctx.userId, {
    id: chatId,
    projectId: body.projectId,
    projectName: body.projectName,
    title: sessionTitle,
  });

  const userMessage: RichChatMessage = {
    id: `msg-user-${crypto.randomUUID()}`,
    role: "user",
    timestamp,
    text: prompt,
  };
  appendChatMessage(ctx.userId, chatId, userMessage);
  incrementUsage(ctx.userId, { messages: 1 });

  const assistantMsgId = `msg-asst-${crypto.randomUUID()}`;
  const isReportRequest =
    /\/compose_insights|\bcompose\b.*\breport\b|\bgenerate\b.*\breport\b|\bdraft\b.*\breport\b|summary\s+report|生成报告|撰写报告|分析报告/i.test(
      prompt
    );

  const allAttached = [...(body.attachedFiles ?? []), ...(body.attachments ?? [])];
  const attachedContext = allAttached
    .slice(0, 5)
    .map((f) => {
      const kind = f.type || f.kind;
      const preview = f.preview || f.previewText;
      return `- ${f.name}${kind ? ` (${kind})` : ""}${
        preview ? `: ${preview.slice(0, 240)}` : ""
      }`;
    })
    .join("\n");

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let streamClosed = false;
      let activeJobId: string | null = null;

      const safeClose = () => {
        if (streamClosed) return;
        streamClosed = true;
        try {
          controller.close();
        } catch {
          // Stream was already closed/aborted by client
        }
      };

      const send = (event: string, payload: unknown) => {
        if (streamClosed || request.signal.aborted) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          streamClosed = true;
        }
      };

      try {
        const savedMemories = body.useSavedMemory ? listMemories(ctx.userId) : [];
        const kbHits = searchKnowledgeBaseLocal(ctx.userId, prompt, 3);

        // ====================================================================
        // Branch A: Report Composition (/compose_insights)
        // ====================================================================
        if (isReportRequest) {
          const plan: AgentPlanStep[] = [
            {
              id: "rp-1",
              label: "Collect session metrics, spatial tables, and verified attributions",
              status: "active",
            },
            {
              id: "rp-2",
              label: "Compose executive KPIs, narrative synthesis, and visual blocks",
              status: "pending",
            },
            {
              id: "rp-3",
              label: "Publish interactive GeoRetina report in Insights Viewer",
              status: "pending",
            },
          ];
          const tools: ToolProgressItem[] = [
            { id: "rt-1", label: "Reading session analysis outputs", icon: "document" },
          ];

          send("init", {
            chatId,
            sessionTitle,
            userMessage,
            assistantMsgId,
            timestamp,
            plan,
            tools,
            commentary:
              "Synthesizing the session's geospatial layers, tables, and verified data sources into an executive report.",
          });

          const latestSession = getChatSession(ctx.userId, chatId);
          const latestAnalyzedMsg = [...(latestSession?.messages ?? [])]
            .reverse()
            .find((m) => m.role === "assistant" && (m.table || m.chart));

          plan[0].status = "completed";
          plan[1].status = "active";
          tools.push({
            id: "rt-2",
            label: "Composing interactive Insights Report document",
            icon: "globe",
          });
          send("progress", { plan, tools });

          let report = latestSession?.reports?.[0];
          if (!report && latestAnalyzedMsg) {
            report = composeGeoRetinaReport({
              title: `${latestSession?.roiName || sessionTitle} Insights Report`,
              category: "GEOSPATIAL INSIGHTS REPORT",
              subtitle:
                latestAnalyzedMsg.introParagraph ||
                "Executive synthesis of geospatial analysis findings.",
              regionName: latestSession?.roiName || "Selected Study Region",
              periodLabel: "Latest Analysis Window",
              resolutionLabel: "Multi-Source Spatial Composite",
              primarySource: latestAnalyzedMsg.attributions?.[0] || "GeoRetina Engine",
              kpis: [
                {
                  label: "Analyzed Layers",
                  value: String(latestSession?.layers.length ?? 1),
                  description: "Spatial overlays bound to this session.",
                  accentColor: "#397D49",
                },
                {
                  label: "Data Sources",
                  value: String(latestAnalyzedMsg.attributions?.length ?? 1),
                  description: (latestAnalyzedMsg.attributions ?? ["Live Geospatial Pipeline"]).join(", "),
                },
                {
                  label: "Knowledge Hits",
                  value: String(kbHits.length),
                  description: "Supporting references matched from Knowledge Base.",
                },
              ],
              summaryParagraph: latestAnalyzedMsg.introParagraph || "Summary compiled from session metrics.",
              contextBullets: latestAnalyzedMsg.contextBullets || [],
              closingParagraph:
                latestAnalyzedMsg.closingParagraph ||
                "Export this report as HTML or Print/PDF from the Share toolbar.",
              chart: latestAnalyzedMsg.chart,
              table: latestAnalyzedMsg.table,
              attributions: latestAnalyzedMsg.attributions || ["GeoRetina Geospatial Engine"],
            });
          }

          if (!report) {
            const location = extractLocationFromPrompt(prompt);
            const analysis = await executeGeospatialAnalysis({
              analysisType: detectAnalysisType(prompt),
              locationQuery: location,
              roiName: body.selectedRoiName,
              roiGeometry: body.selectedRoiGeometry,
              unitSystem: body.unitSystem,
              prompt,
            });
            addChatLayer(ctx.userId, chatId, analysis.layer);
            send("layer", {
              layer: analysis.layer,
              roiName: analysis.regionName,
              roiPolygon: analysis.roiPolygon,
            });
            report = analysis.report;
          }

          addChatReport(ctx.userId, chatId, report);
          send("report", { report });

          plan[1].status = "completed";
          plan[2].status = "completed";
          const elapsedSeconds = Math.max(1, Math.round((Date.now() - startMs) / 1000));

          const assistantMessage: RichChatMessage = {
            id: assistantMsgId,
            role: "assistant",
            timestamp,
            text: "",
            narrative: {
              status: "completed",
              workedLabel: `Worked for ${elapsedSeconds}s`,
              elapsedSeconds,
              plan,
              commentary:
                "Synthesized the spatial metrics, charts, and attributions into a formatted GeoRetina report.",
              tools,
              isThinking: false,
              defaultExpanded: false,
            },
            introParagraph: `I have composed the interactive report **${report.title}** and opened it in the Insights Viewer. You can review the executive KPI cards, embedded chart, data table, and export it as standalone HTML or Print/PDF via the Share button.`,
            attributions: report.attributions,
            artifacts: [
              {
                id: `art-report-${report.id}`,
                kind: "report",
                title: report.title,
                subtitle: "Interactive GeoRetina Report · HTML / PDF Export",
                reportId: report.id,
              },
            ],
            feedback: null,
          };

          appendChatMessage(ctx.userId, chatId, assistantMessage);
          send("complete", { message: assistantMessage, report, chatId });
          safeClose();
          return;
        }

        // ====================================================================
        // Branch B: Knowledge Base Pure Document Query
        // ====================================================================
        const extractedLocation = extractLocationFromPrompt(prompt);
        const isPureKbQuestion =
          kbHits.length > 0 &&
          kbHits[0].score >= 0.45 &&
          !extractedLocation &&
          !body.selectedRoiGeometry &&
          !/map|layer|land cover|heat|air quality|climate|rain|flood|wildfire|forest|ndvi|weather|forecast|aqi|pm2\.5|地图|图层|热岛|空气|气候|洪水|野火|森林|天气/i.test(
            prompt
          );

        if (isPureKbQuestion) {
          const plan: AgentPlanStep[] = [
            { id: "kb-1", label: "Search indexed Knowledge Base documents", status: "completed" },
            { id: "kb-2", label: "Synthesize grounded answer with document citations", status: "active" },
          ];
          const tools: ToolProgressItem[] = [
            {
              id: "kbt-1",
              label: `Retrieved ${kbHits.length} passages from Knowledge Base`,
              icon: "document",
            },
          ];

          send("init", {
            chatId,
            sessionTitle,
            userMessage,
            assistantMsgId,
            timestamp,
            plan,
            tools,
            commentary: "Grounding response in your uploaded Knowledge Base documents.",
          });

          let answerText = `Based on your Knowledge Base documents, here are the most relevant findings for "${prompt}":`;
          const llmModel = getConfiguredLlmModel();
          if (llmModel) {
            try {
              const contextBlock = kbHits
                .map((h, i) => `[${i + 1}] ${h.documentName} (p.${h.page}): ${h.snippet}`)
                .join("\n\n");
              const res = await generateText({
                model: llmModel,
                prompt: `Answer the user's question concisely using ONLY the Knowledge Base passages below. Cite document names.\n\nPassages:\n${contextBlock}\n\nQuestion: ${prompt}`,
              });
              if (res.text.trim()) answerText = res.text.trim();
            } catch {
              // Keep lexical synthesis
            }
          }

          plan[1].status = "completed";
          const elapsedSeconds = Math.max(1, Math.round((Date.now() - startMs) / 1000));
          const assistantMessage: RichChatMessage = {
            id: assistantMsgId,
            role: "assistant",
            timestamp,
            text: "",
            narrative: {
              status: "completed",
              workedLabel: `Worked for ${elapsedSeconds}s`,
              elapsedSeconds,
              plan,
              commentary: "Grounded answer in matched Knowledge Base passages.",
              tools,
              isThinking: false,
              defaultExpanded: false,
            },
            introParagraph: answerText,
            contextHeading: "Matched Knowledge Base citations",
            contextBullets: kbHits.map((h) => ({
              bold: `${h.documentName} (p.${h.page} · relevance ${Math.round(h.score * 100)}%):`,
              text: h.snippet,
            })),
            attributions: Array.from(new Set(kbHits.map((h) => `Knowledge Base: ${h.documentName}`))),
            feedback: null,
          };

          appendChatMessage(ctx.userId, chatId, assistantMessage);
          send("complete", { message: assistantMessage, chatId });
          safeClose();
          return;
        }

        // ====================================================================
        // Branch C: Live Geospatial Analysis Execution (All 14 Official Engines)
        // ====================================================================
        if (ctx.role !== "ADMIN") {
          const usage = getUsageSummary(ctx.userId, ctx.role, ctx.tier, {
            licenseStart: ctx.licenseStart,
            licenseEnd: ctx.licenseEnd,
          });
          if (
            usage.analysisCreditsLimit > 0 &&
            usage.analysisCreditsUsed >= usage.analysisCreditsLimit
          ) {
            send("error", {
              error: `Analysis credit quota reached (${usage.analysisCreditsUsed}/${usage.analysisCreditsLimit}). Purchase additional analysis credits under Billing to run more analyses.`,
            });
            safeClose();
            return;
          }
        }

        const analysisType = detectAnalysisType(prompt);
        const dateRange = extractDateRange(prompt);
        const explicitLocation =
          body.selectedRoiName || extractedLocation || existingSession?.roiName;
        const targetLabel = explicitLocation || "Central Park, New York";

        const plan: AgentPlanStep[] = [
          {
            id: "gp-1",
            label: `Resolve spatial ROI boundary for ${targetLabel}`,
            status: "active",
          },
          {
            id: "gp-2",
            label: `Execute live ${analysisType.replace(/_/g, " ")} geospatial pipeline`,
            status: "pending",
          },
          {
            id: "gp-3",
            label: "Compile tables, visual charts, map layer, and report artifact",
            status: "pending",
          },
        ];

        const tools: ToolProgressItem[] = [
          {
            id: "gt-1",
            label: body.selectedRoiGeometry
              ? `Using selected ROI: ${targetLabel}`
              : `Geocoding ${targetLabel}`,
            icon: "pin",
          },
        ];

        send("init", {
          chatId,
          sessionTitle,
          userMessage,
          assistantMsgId,
          timestamp,
          plan,
          tools,
          commentary: `Resolving study boundary for ${targetLabel} and preparing the ${analysisType.replace(/_/g, " ")} pipeline.`,
        });

        const jobId = crypto.randomUUID();
        activeJobId = jobId;
        createAnalysisJob({
          id: jobId,
          userId: ctx.userId,
          chatId,
          analysisType,
          title: `${analysisType} — ${targetLabel}`,
          status: "running",
          progress: 25,
          engine: "osm-turf",
          params: {
            location: targetLabel,
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            startDate2: dateRange.startDate2,
            endDate2: dateRange.endDate2,
            unitSystem: body.unitSystem ?? "metric",
          },
          createdAt: new Date().toISOString(),
        });

        plan[0].status = "completed";
        plan[1].status = "active";
        tools.push({
          id: "gt-2",
          label: `Running live geospatial analysis (${analysisType.replace(/_/g, " ")})`,
          icon: "globe",
        });
        if (kbHits.length > 0) {
          tools.push({
            id: "gt-kb",
            label: `Cross-referencing ${kbHits.length} Knowledge Base passage(s)`,
            icon: "document",
          });
        }
        send("progress", { plan, tools });

        const result = await executeGeospatialAnalysis({
          analysisType,
          locationQuery: explicitLocation,
          roiName: body.selectedRoiName,
          roiGeometry: body.selectedRoiGeometry,
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          startDate2: dateRange.startDate2,
          endDate2: dateRange.endDate2,
          unitSystem: body.unitSystem,
          prompt,
        });

        let introParagraph = result.summaryParagraph;
        const llmModel = getConfiguredLlmModel();
        if (llmModel) {
          try {
            const memoryText = savedMemories.length
              ? `User Saved Memories:\n${savedMemories.map((m) => `- ${m.content}`).join("\n")}\n\n`
              : "";
            const kbText = kbHits.length
              ? `Knowledge Base Context:\n${kbHits.map((h) => `- [${h.documentName} p.${h.page}] ${h.snippet}`).join("\n")}\n\n`
              : "";
            const attachText = attachedContext
              ? `Attached User Files:\n${attachedContext}\n\n`
              : "";
            const llmRes = await generateText({
              model: llmModel,
              prompt: `You are GeoRetina AI, a concise senior geospatial analyst. Rewrite a clear, factual 2-sentence executive summary answering the user's question using ONLY the verified metrics below. Match the user's language (Chinese if they asked in Chinese, English otherwise) and preferred units (${body.unitSystem ?? "metric"}).\n\n${memoryText}${kbText}${attachText}User Question: ${prompt}\nRegion: ${result.regionName} (${result.areaSqKm} km²)\nVerified Summary: ${result.summaryParagraph}\nTable: ${JSON.stringify(result.table.rows)}`,
            });
            if (llmRes.text.trim()) {
              introParagraph = llmRes.text.trim();
            }
          } catch {
            // Keep verified deterministic summary
          }
        }

        // Persist ROI (deduplicated per chatId + name), layer, report, and completed analysis job
        upsertChatSession(ctx.userId, {
          id: chatId,
          roiName: result.regionName,
          roiPolygon: result.roiPolygon,
        });
        const existingRois = listRoiGeometries(ctx.userId);
        const alreadySaved = existingRois.some(
          (r) => r.chatId === chatId && r.name.toLowerCase() === result.regionName.toLowerCase()
        );
        if (!alreadySaved) {
          createRoiGeometry(ctx.userId, {
            name: result.regionName,
            geometry: result.roiPolygon,
            areaSqKm: result.areaSqKm,
            source: body.selectedRoiGeometry ? "drawn" : "geocoded",
            chatId,
          });
        }
        addChatLayer(ctx.userId, chatId, result.layer);
        addChatReport(ctx.userId, chatId, result.report);
        incrementUsage(ctx.userId, { analysisCredits: 1 });

        updateAnalysisJob(jobId, {
          status: "succeeded",
          progress: 100,
          engine: result.engine,
          title: result.title,
          stats: {
            summary: introParagraph,
            table: result.table,
            chart: result.chart,
            kpis: result.kpis,
            attributions: result.attributions,
          },
          layerData: result.layer,
          reportId: result.report.id,
          completedAt: new Date().toISOString(),
        });
        activeJobId = null;

        send("layer", {
          layer: result.layer,
          roiName: result.regionName,
          roiPolygon: result.roiPolygon,
        });
        send("report", { report: result.report });

        plan[1].status = "completed";
        plan[2].status = "completed";
        const elapsedSeconds = Math.max(1, Math.round((Date.now() - startMs) / 1000));

        const extraKbBullets = kbHits.map((h) => ({
          bold: `Knowledge Base (${h.documentName} · p.${h.page}):`,
          text: h.snippet.slice(0, 220),
        }));

        const assistantMessage: RichChatMessage = {
          id: assistantMsgId,
          role: "assistant",
          timestamp,
          text: "",
          narrative: {
            status: "completed",
            workedLabel: `Worked for ${elapsedSeconds}s`,
            elapsedSeconds,
            plan,
            commentary: `Completed ${result.title} via ${result.attributions[0]}.`,
            tools,
            isThinking: false,
            defaultExpanded: false,
          },
          introParagraph,
          tableLead: result.tableLead,
          table: result.table,
          contextHeading: result.contextHeading,
          contextBullets: [...result.contextBullets, ...extraKbBullets],
          chart: result.chart,
          closingParagraph: result.closingParagraph,
          attributions: Array.from(
            new Set([
              ...result.attributions,
              ...kbHits.map((h) => `Knowledge Base: ${h.documentName}`),
            ])
          ),
          artifacts: [
            {
              id: `art-layer-${result.layer.id}`,
              kind: result.layer.kind,
              title: result.layer.name,
              subtitle: `${result.areaSqKm} km² · ${result.attributions[0]}`,
              layerId: result.layer.id,
            },
            {
              id: `art-report-${result.report.id}`,
              kind: "report",
              title: result.report.title,
              subtitle: "Interactive GeoRetina Report · HTML / PDF Export",
              reportId: result.report.id,
            },
          ],
          feedback: null,
        };

        appendChatMessage(ctx.userId, chatId, assistantMessage);
        send("complete", {
          message: assistantMessage,
          layer: result.layer,
          report: result.report,
          jobId,
          chatId,
        });
        safeClose();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Geospatial analysis failed";
        if (activeJobId) {
          updateAnalysisJob(activeJobId, {
            status: "failed",
            progress: 100,
            errorMessage: msg,
            completedAt: new Date().toISOString(),
          });
          activeJobId = null;
        }
        send("error", { error: msg });
        safeClose();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
