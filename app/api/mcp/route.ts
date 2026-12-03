import { NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import {
  addChatReport,
  getReportById,
  listProjects,
  searchKnowledgeBaseLocal,
} from "@/lib/backend/store";
import { geocodeLocation } from "@/lib/geospatial/geocoder";
import {
  ANALYSIS_CATALOG,
  executeGeospatialAnalysis,
  type AnalysisTypeId,
} from "@/lib/geospatial/analysis-engine";

export const maxDuration = 60;

const MCP_TOOLS = [
  {
    name: "georetina_list_analyses",
    description: "List all available geospatial analysis pipelines in GeoRetina AI / chat2geo.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "georetina_geocode",
    description: "Geocode a location name to coordinates, bounding box, and ROI GeoJSON polygon.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "City, park, address, or region name" },
      },
      required: ["query"],
    },
  },
  {
    name: "georetina_run_analysis",
    description:
      "Execute a live geospatial analysis (lulc_dynamic_world, urban_heat_island, air_pollution, climate_risk, lulc_change, roi_spatial_profile) and return structured KPIs, data tables, and a report ID.",
    inputSchema: {
      type: "object",
      properties: {
        analysis_type: {
          type: "string",
          enum: ANALYSIS_CATALOG.map((c) => c.id),
        },
        location: { type: "string", description: "Region or city name" },
        start_date: { type: "string", description: "YYYY-MM-DD" },
        end_date: { type: "string", description: "YYYY-MM-DD" },
      },
      required: ["analysis_type", "location"],
    },
  },
  {
    name: "georetina_search_knowledge_base",
    description: "Search the user's indexed Knowledge Base documents with citations.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        limit: { type: "number" },
      },
      required: ["query"],
    },
  },
  {
    name: "georetina_list_projects",
    description: "List workspace projects belonging to the authenticated user.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "georetina_get_report",
    description: "Retrieve a generated GeoRetina report by report_id.",
    inputSchema: {
      type: "object",
      properties: {
        report_id: { type: "string" },
      },
      required: ["report_id"],
    },
  },
];

export async function GET() {
  return NextResponse.json({
    protocol: "model-context-protocol",
    transport: "http-jsonrpc-2.0",
    server: { name: "chat2geo-georetina-mcp", version: "2.0.0" },
    tools: MCP_TOOLS,
  });
}

export async function POST(request: Request) {
  const ctx = await resolveRequestContext(request);
  if (!ctx) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } },
      { status: 401 }
    );
  }

  let rpc: {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };
  try {
    rpc = (await request.json()) as typeof rpc;
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      { status: 400 }
    );
  }

  const id = rpc.id ?? null;

  if (rpc.method === "initialize") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: { name: "chat2geo-georetina-mcp", version: "2.0.0" },
        capabilities: { tools: {} },
      },
    });
  }

  if (rpc.method === "tools/list") {
    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS },
    });
  }

  if (rpc.method === "tools/call") {
    const toolName = String(rpc.params?.name ?? "");
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;

    try {
      let data: unknown;
      switch (toolName) {
        case "georetina_list_analyses":
          data = ANALYSIS_CATALOG;
          break;
        case "georetina_geocode":
          data = await geocodeLocation(String(args.query ?? ""), { limit: 3 });
          break;
        case "georetina_run_analysis": {
          const output = await executeGeospatialAnalysis({
            analysisType: (String(args.analysis_type || "lulc_dynamic_world") as AnalysisTypeId),
            locationQuery: String(args.location || "Central Park, New York"),
            startDate: args.start_date ? String(args.start_date) : undefined,
            endDate: args.end_date ? String(args.end_date) : undefined,
          });
          addChatReport(ctx.userId, null, output.report);
          data = {
            title: output.title,
            region: output.regionName,
            area_sq_km: output.areaSqKm,
            engine: output.engine,
            summary: output.summaryParagraph,
            kpis: output.kpis,
            table: output.table,
            attributions: output.attributions,
            report_id: output.report.id,
          };
          break;
        }
        case "georetina_search_knowledge_base":
          data = searchKnowledgeBaseLocal(
            ctx.userId,
            String(args.query ?? ""),
            typeof args.limit === "number" ? args.limit : 5
          );
          break;
        case "georetina_list_projects":
          data = listProjects(ctx.userId);
          break;
        case "georetina_get_report":
          data = getReportById(ctx.userId, String(args.report_id ?? ""))?.report ?? null;
          break;
        default:
          return NextResponse.json({
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unknown tool: ${toolName}` },
          });
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        },
      });
    } catch (err) {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : "Tool call failed",
        },
      });
    }
  }

  return NextResponse.json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Unsupported method: ${rpc.method ?? ""}` },
  });
}
