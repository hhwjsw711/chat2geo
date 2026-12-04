import { create } from "zustand";

export interface AgentPlanStep {
  id: string;
  label: string;
  status: "pending" | "active" | "completed";
}

export interface ToolProgressItem {
  id: string;
  label: string;
  icon: "pin" | "globe" | "document";
}

export interface DataTableBlock {
  headers: string[];
  rows: string[][];
}

export interface ChartBarItem {
  label: string;
  value: number;
  displayValue: string;
  color: string;
  highlighted?: boolean;
}

export interface ChartSeriesItem {
  label: string;
  color: string;
  points: Array<{ x: string; y: number; displayValue?: string }>;
}

export interface InlineChartBlock {
  id: string;
  title: string;
  chartType?: "bar" | "line" | "histogram";
  xAxisLabel: string;
  yAxisLabel?: string;
  unitSuffix?: string;
  minValue?: number;
  maxValue: number;
  ticks: number[];
  bars: ChartBarItem[];
  series?: ChartSeriesItem[];
  footnote?: string;
}

export interface ResultArtifact {
  id: string;
  kind: "raster" | "vector" | "report";
  title: string;
  subtitle: string;
  layerId?: string;
  reportId?: string;
}

export interface RichChatMessage {
  id: string;
  role: "user" | "assistant";
  timestamp: string;
  createdAt?: string;
  text: string;
  /** Optional structured narrative blocks for assistant responses */
  narrative?: {
    status: "streaming" | "completed";
    workedLabel: string;
    elapsedSeconds: number;
    plan: AgentPlanStep[];
    commentary: string;
    tools: ToolProgressItem[];
    isThinking?: boolean;
    defaultExpanded?: boolean;
  };
  introParagraph?: string;
  tableLead?: string;
  table?: DataTableBlock;
  contextHeading?: string;
  contextBullets?: Array<{ bold?: string; text: string }>;
  chart?: InlineChartBlock;
  closingParagraph?: string;
  attributions?: string[];
  artifacts?: ResultArtifact[];
  feedback?: "up" | "down" | null;
}

export interface ReportKpiCard {
  label: string;
  value: string;
  unit?: string;
  description: string;
  accentColor?: string;
}

export interface ReportMetadataItem {
  label: string;
  value: string;
}

export interface GeoRetinaReport {
  id: string;
  slug: string;
  category: string;
  title: string;
  subtitle: string;
  metadata: ReportMetadataItem[];
  kpis: ReportKpiCard[];
  sections: Array<{
    heading: string;
    paragraphs: string[];
  }>;
  chart?: InlineChartBlock;
  table?: DataTableBlock;
  attributions: string[];
  createdAt: string;
}

export interface LayerLegendEntry {
  label: string;
  color: string;
  share?: string;
}

export interface AnalysisMapLayer {
  id: string;
  name: string;
  createdAt: string;
  visible: boolean;
  opacity: number;
  kind: "raster" | "vector";
  center: [number, number];
  zoom: number;
  bounds: [[number, number], [number, number]];
  legend: LayerLegendEntry[];
  geojson?: GeoJSON.FeatureCollection;
  tileUrl?: string;
}

export interface ChatAnalysisSession {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  messages: RichChatMessage[];
  layers: AnalysisMapLayer[];
  reports: GeoRetinaReport[];
  roiName?: string;
  roiPolygon?: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

export const CENTRAL_PARK_CHAT_ID = "2848faad-b73e-4aa1-a0d7-2df2d366ba94";

export const DYNAMIC_WORLD_LEGEND: LayerLegendEntry[] = [
  { label: "Built Area", color: "#C4281B", share: "68.62%" },
  { label: "Water", color: "#419BDF", share: "18.24%" },
  { label: "Trees", color: "#397D49", share: "12.92%" },
  { label: "Grass", color: "#88B053", share: "0.19%" },
  { label: "Crops", color: "#E49635", share: "0.02%" },
  { label: "Flooded Vegetation", color: "#7A87C6", share: "0%" },
  { label: "Shrub & Scrub", color: "#DFC35A", share: "0%" },
  { label: "Bare Ground", color: "#A59B8F", share: "0%" },
  { label: "Snow & Ice", color: "#B39FE1", share: "0%" },
];

export const CENTRAL_PARK_ROI_POLYGON: GeoJSON.Polygon = {
  type: "Polygon",
  coordinates: [
    [
      [-73.9895, 40.7615],
      [-73.9425, 40.7615],
      [-73.9425, 40.8035],
      [-73.9895, 40.8035],
      [-73.9895, 40.7615],
    ],
  ],
};

export const CENTRAL_PARK_LAYER: AnalysisMapLayer = {
  id: "layer-central-park-lulc-2020",
  name: "Land Use/Land Cover - Central Park Land Cover Map Summer 2020",
  createdAt: "Dec 3, 2026 11:16",
  visible: true,
  opacity: 0.9,
  kind: "raster",
  center: [-73.966, 40.7825],
  zoom: 13.1,
  bounds: [
    [-73.9895, 40.7615],
    [-73.9425, 40.8035],
  ],
  legend: DYNAMIC_WORLD_LEGEND,
};

export const CENTRAL_PARK_CHART: InlineChartBlock = {
  id: "chart-central-park-summer-2020",
  title: "Summer 2020 land cover share in the Central Park area",
  xAxisLabel: "% of valid pixels",
  maxValue: 80,
  ticks: [0, 20, 40, 60, 80],
  bars: [
    { label: "Built Area", value: 68.62, displayValue: "68.62%", color: "#C4281B" },
    { label: "Water", value: 18.24, displayValue: "18.24%", color: "#419BDF" },
    {
      label: "Trees",
      value: 12.92,
      displayValue: "12.92% (answer)",
      color: "#397D49",
      highlighted: true,
    },
    { label: "Grass", value: 0.19, displayValue: "0.19%", color: "#88B053" },
    { label: "Crops", value: 0.02, displayValue: "0.02%", color: "#E49635" },
  ],
  footnote: "Note: Flooded Vegetation, Shrub & Scrub, Bare Ground, and Snow & Ice were 0%.",
};

export const CENTRAL_PARK_TABLE: DataTableBlock = {
  headers: ["Class", "Share", "Pixel count"],
  rows: [
    ["Built Area", "68.62%", "163,792"],
    ["Water", "18.24%", "43,537"],
    ["Trees", "12.92%", "30,849"],
    ["Grass", "0.19%", "450"],
    ["Crops", "0.02%", "52"],
    ["Flooded Vegetation, Shrub & Scrub, Bare Ground, Snow & Ice", "0%", "0"],
  ],
};

export const CENTRAL_PARK_REPORT: GeoRetinaReport = {
  id: "20200601-4c7a-4b88-9f12-000000000001",
  slug: "central-park-land-cover-report-2020",
  category: "LAND COVER & URBAN CANOPY ASSESSMENT",
  title: "Central Park Land Cover & Tree Canopy",
  subtitle:
    "A spatial breakdown of summer 2020 land cover classes around Central Park, New York using Google Dynamic World V1 (10 m Sentinel-2 composite).",
  metadata: [
    { label: "STUDY REGION", value: "Central Park, New York" },
    { label: "ANALYSIS PERIOD", value: "Summer 2020" },
    { label: "DATA RESOLUTIONS", value: "10m (Sentinel-2 L1C)" },
    { label: "PRIMARY TARGET", value: "Google Dynamic World V1" },
  ],
  kpis: [
    {
      label: "Tree Cover Share",
      value: "12.92%",
      description:
        "30,849 valid 10 m pixels classified as Trees across the analyzed square ROI.",
      accentColor: "#397D49",
    },
    {
      label: "Built Area Share",
      value: "68.62%",
      description:
        "163,792 pixels spanning surrounding Manhattan blocks included in the bounding ROI.",
    },
    {
      label: "Mean Confidence",
      value: "0.6754",
      description:
        "Moderate classification confidence (0–1 scale) across 22 Sentinel-2 L1C scenes.",
    },
  ],
  sections: [
    {
      heading: "Context & Analysis Objectives",
      paragraphs: [
        'For summer 2020, tree cover (the closest Dynamic World class to "forest") makes up 12.92% of the analyzed area around Central Park, New York. Built Area accounts for 68.62% and Water makes up 18.24%, reflecting the Jacqueline Kennedy Onassis Reservoir, nearby Hudson and East River margins, and dense surrounding Manhattan neighborhoods inside the square ROI.',
        "The objective of this assessment is to establish an auditable 10 m land cover baseline from 22 cloud-screened Sentinel-2 scenes and quantify canopy vs. impervious surface distribution. Tightening the ROI polygon strictly to the park perimeter increases the park-only tree canopy share substantially.",
      ],
    },
    {
      heading: "Key Spatial Context",
      paragraphs: [
        '"Trees" represents tree cover in general, including forests, woodlots, and urban tree canopy rather than a strict forest-only definition. Grass (0.19%, 450 pixels) and Crops (0.02%, 52 pixels) form minor vegetated classes, while Flooded Vegetation, Shrub & Scrub, Bare Ground, and Snow & Ice each registered 0%.',
      ],
    },
  ],
  chart: CENTRAL_PARK_CHART,
  table: CENTRAL_PARK_TABLE,
  attributions: [
    "Dataset: Google Dynamic World V1",
    "Data source: Sentinel-2 L1C / Dynamic World",
    "Provider: GeoRetina",
    "License: CC-BY-4.0",
  ],
  createdAt: "2026-12-03T11:16:00Z",
};

export const FOREST_LOSS_DOC_REPORT: GeoRetinaReport = {
  id: "20240511-4c7a-4b88-9f12-000000000002",
  slug: "forest-loss-report-area-audit",
  category: "DEFORESTATION & LAND CHANGE ASSESSMENT",
  title: "Forest Loss & Driver Attribution",
  subtitle:
    "A spatial and temporal analysis of tree cover dynamics in Querência, Mato Grosso, Brazil over a 24-year timeframe (2001–2024).",
  metadata: [
    { label: "STUDY REGION", value: "Querência, Mato Grosso, Brazil" },
    { label: "ANALYSIS PERIOD", value: "2001 – 2024" },
    { label: "DATA RESOLUTIONS", value: "30m (Loss) / 1km (Drivers)" },
    { label: "PRIMARY TARGET", value: "UMD Global Forest Change" },
  ],
  kpis: [
    {
      label: "Total Canopy Area Cleared",
      value: "19,913.3",
      unit: "ha",
      description:
        "Aggregate forest loss spanning the entire 2001–2024 study period.",
      accentColor: "#ef4444",
    },
    {
      label: "Proportional Forest Loss",
      value: "23.71%",
      description:
        "Percentage reduction compared to the baseline forest stock measured in the year 2000 (83,973.27 ha).",
    },
    {
      label: "Primary Landscape Driver",
      value: "Permanent Agri",
      description:
        "Attributed to 72.49% of all loss incidents, identifying commercial farming expansion as the core mechanism.",
    },
  ],
  sections: [
    {
      heading: "Context & Analysis Objectives",
      paragraphs: [
        "Located in the eastern segment of Mato Grosso, Querência lies at the critical transition zone between the Amazon rainforest basin and the tropical grasslands of the Cerrado. This geographic position makes the region highly dynamic and susceptible to environmental shifts driven by the agricultural frontier expansion.",
        "The objective of this assessment is to construct a rigorous, space-time historical baseline of tree cover loss in Querência to identify key spatial drivers, annual peaks, and underlying patterns of deforestation. By combining UMD Global Forest Change 30 m loss layers with World Resources Institute Global Forest Loss Drivers (1 km), the analysis isolates permanent agricultural conversion from wildfire and shifting cultivation.",
      ],
    },
  ],
  attributions: [
    "Data source: World Resources Institute Global Forest Loss Drivers dataset, driver attribution feature type",
    "Nominal resolution: 1,111.95 m",
    "Time period: 2001–2024",
    "Analysis date: 2026-05-11",
  ],
  createdAt: "2026-05-11T00:00:00Z",
};

export function createCentralParkHarvestedSession(): ChatAnalysisSession {
  return {
    id: CENTRAL_PARK_CHAT_ID,
    title: "Central Park 2020 Summer Forest Cover Percentage",
    projectId: "56302d00-5ebb-425b-a602-954d052f7573",
    projectName: "Personal Workspace",
    roiName: "Central Park, NY - Square ROI",
    roiPolygon: CENTRAL_PARK_ROI_POLYGON,
    layers: [CENTRAL_PARK_LAYER],
    reports: [CENTRAL_PARK_REPORT],
    messages: [
      {
        id: "abfea88e-f091-4b8e-8fd3-0e8ed239b3b3",
        role: "user",
        timestamp: "11:15",
        createdAt: "2026-12-03T11:15:00Z",
        text: "What is the forest cover percentage for the summer of 2020 in Central Park, New York?",
      },
      {
        id: "1a103ce0-f496-4f22-ac4b-4a0a984cd9a6",
        role: "assistant",
        timestamp: "11:15",
        createdAt: "2026-12-03T11:16:00Z",
        text: 'For summer 2020, tree cover (the closest class to "forest") makes up 12.92% of the analyzed area around Central Park, based on Dynamic World land cover classification.',
        narrative: {
          status: "completed",
          workedLabel: "Worked for 1m 44s",
          elapsedSeconds: 104,
          plan: [
            {
              id: "roi",
              label: "Creating ROI around Central Park, New York",
              status: "completed",
            },
            {
              id: "lc",
              label: "Mapping summer 2020 land cover in Central Park",
              status: "completed",
            },
          ],
          commentary:
            "First, I'll create a region of interest around Central Park. Now I'll map the summer 2020 land cover for this area.",
          tools: [
            {
              id: "tooluse_yWGIuuX26b8m0wxOX9lE16",
              label: "Mapping summer 2020 land cover in Central Park",
              icon: "globe",
            },
          ],
          defaultExpanded: false,
        },
        introParagraph:
          'For summer 2020, **tree cover (the closest class to "forest") makes up 12.92% of the analyzed area around Central Park**, based on Dynamic World land cover classification.',
        tableLead:
          "Land cover breakdown (share of valid pixels in the area of interest):",
        table: CENTRAL_PARK_TABLE,
        contextHeading: "Key context:",
        contextBullets: [
          {
            bold: "Built Area is the dominant class.",
            text: " That is unexpected for the park itself, which suggests the region analyzed likely extends into the surrounding Manhattan streets and neighborhoods. Check the region outline on the map. If it reaches beyond the park boundary, the tree share for the park alone would likely be higher than 12.92%.",
          },
          {
            bold: '"Trees" means tree cover in general,',
            text: " including forests, woodlots, and urban tree canopy. It is not a strict forest definition.",
          },
          {
            text: "The composite drew on **22 Sentinel-2 scenes**. Mean classification confidence was **0.6754**, on a 0–1 scale, which is moderate.",
          },
        ],
        chart: CENTRAL_PARK_CHART,
        closingParagraph:
          "The land cover map is on your map now and is available to download. If you'd like a figure for the park alone, I can rerun the analysis with a region drawn tightly to the park boundary.",
        attributions: [
          "Dataset: Google Dynamic World V1",
          "Data source: Sentinel-2 L1C / Dynamic World",
          "Provider: GeoRetina",
          "License: CC-BY-4.0",
        ],
        artifacts: [
          {
            id: "artifact-central-park-lulc",
            kind: "raster",
            title:
              "Land Use/Land Cover - Central Park Land Cover Map Summer 2020",
            subtitle: "Click to open map",
            layerId: CENTRAL_PARK_LAYER.id,
          },
        ],
        feedback: null,
      },
    ],
  };
}

interface ChatAnalysisStoreState {
  sessions: Record<string, ChatAnalysisSession>;
  activeReportId: string | null;
  focusedLayerId: string | null;
  activeStreamingChatId: string | null;

  getSession: (chatId: string) => ChatAnalysisSession | undefined;
  ensureSession: (chatId: string, projectId?: string, projectName?: string) => ChatAnalysisSession;
  appendMessage: (chatId: string, msg: RichChatMessage) => void;
  updateMessage: (
    chatId: string,
    messageId: string,
    updater: (msg: RichChatMessage) => RichChatMessage
  ) => void;
  truncateMessagesFrom: (chatId: string, messageId: string) => void;
  setMessageFeedback: (chatId: string, messageId: string, feedback: "up" | "down" | null) => void;
  addLayerToSession: (chatId: string, layer: AnalysisMapLayer) => void;
  toggleLayerVisibility: (chatId: string, layerId: string) => void;
  setAllLayersVisibility: (chatId: string, visible: boolean) => void;
  setLayerOpacity: (chatId: string, layerId: string, opacity: number) => void;
  reorderLayerInSession: (chatId: string, fromIndex: number, toIndex: number) => void;
  removeLayerFromSession: (chatId: string, layerId: string) => void;
  addReportToSession: (chatId: string, report: GeoRetinaReport) => void;
  setActiveReportId: (reportId: string | null) => void;
  setFocusedLayerId: (layerId: string | null) => void;
  setActiveStreamingChatId: (chatId: string | null) => void;
  setSessionTitle: (chatId: string, title: string) => void;
  setSessionRoi: (chatId: string, roiName: string, roiPolygon: GeoJSON.Polygon | GeoJSON.MultiPolygon) => void;
  replaceSession: (session: ChatAnalysisSession) => void;
  removeSession: (chatId: string) => void;
}

export const useChatAnalysisStore = create<ChatAnalysisStoreState>((set, get) => ({
  sessions: {},
  activeReportId: null,
  focusedLayerId: null,
  activeStreamingChatId: null,

  getSession: (chatId) => get().sessions[chatId],

  ensureSession: (chatId, projectId = "56302d00-5ebb-425b-a602-954d052f7573", projectName = "Personal Workspace") => {
    const existing = get().sessions[chatId];
    if (existing) return existing;
    const created: ChatAnalysisSession = {
      id: chatId,
      title: "New Analysis",
      projectId,
      projectName,
      messages: [],
      layers: [],
      reports: [],
    };
    set((state) => ({
      sessions: { ...state.sessions, [chatId]: created },
    }));
    return created;
  },

  appendMessage: (chatId, msg) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            messages: [...session.messages, msg],
          },
        },
      };
    }),

  updateMessage: (chatId, messageId, updater) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            messages: session.messages.map((m) => (m.id === messageId ? updater(m) : m)),
          },
        },
      };
    }),

  truncateMessagesFrom: (chatId, messageId) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      const idx = session.messages.findIndex((m) => m.id === messageId);
      if (idx === -1) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            messages: session.messages.slice(0, idx),
          },
        },
      };
    }),

  setMessageFeedback: (chatId, messageId, feedback) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            messages: session.messages.map((m) =>
              m.id === messageId
                ? { ...m, feedback: m.feedback === feedback ? null : feedback }
                : m
            ),
          },
        },
      };
    }),

  addLayerToSession: (chatId, layer) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      if (session.layers.some((l) => l.id === layer.id)) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: [layer, ...session.layers],
          },
        },
      };
    }),

  toggleLayerVisibility: (chatId, layerId) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: session.layers.map((l) =>
              l.id === layerId ? { ...l, visible: !l.visible } : l
            ),
          },
        },
      };
    }),

  setAllLayersVisibility: (chatId, visible) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: session.layers.map((l) => ({ ...l, visible })),
          },
        },
      };
    }),

  setLayerOpacity: (chatId, layerId, opacity) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: session.layers.map((l) =>
              l.id === layerId ? { ...l, opacity: Math.max(0, Math.min(1, opacity)) } : l
            ),
          },
        },
      };
    }),

  reorderLayerInSession: (chatId, fromIndex, toIndex) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= session.layers.length ||
        toIndex >= session.layers.length ||
        fromIndex === toIndex
      ) {
        return state;
      }
      const next = [...session.layers];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: next,
          },
        },
      };
    }),

  removeLayerFromSession: (chatId, layerId) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            layers: session.layers.filter((l) => l.id !== layerId),
          },
        },
      };
    }),

  addReportToSession: (chatId, report) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      const exists = session.reports.some((r) => r.id === report.id);
      return {
        sessions: {
          ...state.sessions,
          [chatId]: {
            ...session,
            reports: exists
              ? session.reports.map((r) => (r.id === report.id ? report : r))
              : [report, ...session.reports],
          },
        },
      };
    }),

  setActiveReportId: (reportId) => set({ activeReportId: reportId }),
  setFocusedLayerId: (layerId) => set({ focusedLayerId: layerId }),
  setActiveStreamingChatId: (chatId) => set({ activeStreamingChatId: chatId }),
  setSessionTitle: (chatId, title) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: { ...session, title },
        },
      };
    }),
  setSessionRoi: (chatId, roiName, roiPolygon) =>
    set((state) => {
      const session = state.sessions[chatId];
      if (!session) return state;
      return {
        sessions: {
          ...state.sessions,
          [chatId]: { ...session, roiName, roiPolygon },
        },
      };
    }),
  replaceSession: (session) =>
    set((state) => ({
      sessions: {
        ...state.sessions,
        [session.id]: session,
      },
    })),
  removeSession: (chatId) =>
    set((state) => {
      const next = { ...state.sessions };
      delete next[chatId];
      return { sessions: next };
    }),
}));
