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
  { label: "建设用地", color: "#C4281B", share: "68.62%" },
  { label: "水体", color: "#419BDF", share: "18.24%" },
  { label: "林地/乔木", color: "#397D49", share: "12.92%" },
  { label: "草地", color: "#88B053", share: "0.19%" },
  { label: "耕地", color: "#E49635", share: "0.02%" },
  { label: "淹没植被", color: "#7A87C6", share: "0%" },
  { label: "灌丛", color: "#DFC35A", share: "0%" },
  { label: "裸地", color: "#A59B8F", share: "0%" },
  { label: "冰雪", color: "#B39FE1", share: "0%" },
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
  name: "土地利用/覆盖（LULC）— 纽约中央公园 2020 年夏季土地覆盖图",
  createdAt: "2026-12-03 11:16",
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
  title: "2020 年夏季纽约中央公园区域土地覆盖占比",
  xAxisLabel: "有效像元占比（%）",
  maxValue: 80,
  ticks: [0, 20, 40, 60, 80],
  bars: [
    { label: "建设用地", value: 68.62, displayValue: "68.62%", color: "#C4281B" },
    { label: "水体", value: 18.24, displayValue: "18.24%", color: "#419BDF" },
    {
      label: "林地/乔木",
      value: 12.92,
      displayValue: "12.92%（结果）",
      color: "#397D49",
      highlighted: true,
    },
    { label: "草地", value: 0.19, displayValue: "0.19%", color: "#88B053" },
    { label: "耕地", value: 0.02, displayValue: "0.02%", color: "#E49635" },
  ],
  footnote: "注：淹没植被、灌丛、裸地与冰雪占比均为 0%。",
};

export const CENTRAL_PARK_TABLE: DataTableBlock = {
  headers: ["地类", "占比", "像元数"],
  rows: [
    ["建设用地", "68.62%", "163,792"],
    ["水体", "18.24%", "43,537"],
    ["林地/乔木", "12.92%", "30,849"],
    ["草地", "0.19%", "450"],
    ["耕地", "0.02%", "52"],
    ["淹没植被、灌丛、裸地、冰雪", "0%", "0"],
  ],
};

export const CENTRAL_PARK_REPORT: GeoRetinaReport = {
  id: "20200601-4c7a-4b88-9f12-000000000001",
  slug: "central-park-land-cover-report-2020",
  category: "土地覆盖与城市树冠评估",
  title: "纽约中央公园土地覆盖与树冠分布报告",
  subtitle:
    "基于 Google Dynamic World V1（Sentinel-2 10 米合成影像）的纽约中央公园 2020 年夏季土地覆盖空间解析。",
  metadata: [
    { label: "研究区（ROI）", value: "纽约中央公园" },
    { label: "分析时段", value: "2020 年夏季" },
    { label: "数据分辨率", value: "10m（Sentinel-2 L1C）" },
    { label: "核心数据源", value: "Google Dynamic World V1" },
  ],
  kpis: [
    {
      label: "乔木覆盖占比",
      value: "12.92%",
      description:
        "方形研究区（ROI）内共有 30,849 个有效 10 米像元被识别为林地/乔木。",
      accentColor: "#397D49",
    },
    {
      label: "建设用地占比",
      value: "68.62%",
      description:
        "163,792 个像元覆盖研究区外包框内的曼哈顿周边街区。",
    },
    {
      label: "平均分类置信度",
      value: "0.6754",
      description:
        "基于 22 景 Sentinel-2 L1C 影像的中等分类置信度（0–1 区间）。",
    },
  ],
  sections: [
    {
      heading: "背景与分析目标",
      paragraphs: [
        "2020 年夏季，在纽约中央公园周边分析范围内，林地/乔木（Dynamic World 中最接近“森林”的地类）占比为 12.92%。建设用地占比达 68.62%，水体占比 18.24%，主要反映了杰奎琳·肯尼迪·奥纳西斯水库、邻近哈德逊河与东河沿岸水域，以及方形研究区（ROI）内高密度的曼哈顿周边街区。",
        "本次评估旨在基于 22 景去云 Sentinel-2 影像建立可追溯的 10 米土地覆盖基线，量化城市树冠与不透水面的空间分布。如将研究区（ROI）多边形精确收缩至公园边界内，公园内部的树冠覆盖率将会显著提升。",
      ],
    },
    {
      heading: "关键空间特征",
      paragraphs: [
        "“林地/乔木”涵盖广义的树木覆盖，包括天然林、林地及城市行道树与公园树冠，并非严格意义上的森林定义。草地（0.19%，450 个像元）与耕地（0.02%，52 个像元）为次要植被地类；淹没植被、灌丛、裸地与冰雪占比均为 0%。",
      ],
    },
  ],
  chart: CENTRAL_PARK_CHART,
  table: CENTRAL_PARK_TABLE,
  attributions: [
    "数据集：Google Dynamic World V1",
    "数据源：Sentinel-2 L1C / Dynamic World",
    "服务提供方：Chat2Geo",
    "许可协议：CC-BY-4.0",
  ],
  createdAt: "2026-12-03T11:16:00Z",
};

export const FOREST_LOSS_DOC_REPORT: GeoRetinaReport = {
  id: "20240511-4c7a-4b88-9f12-000000000002",
  slug: "forest-loss-report-area-audit",
  category: "森林砍伐与土地变化评估",
  title: "森林损毁与驱动因素归因报告",
  subtitle:
    "巴西马托格罗索州凯伦西亚（Querência）24 年周期（2001–2024 年）树冠动态时空分析。",
  metadata: [
    { label: "研究区（ROI）", value: "巴西马托格罗索州凯伦西亚" },
    { label: "分析时段", value: "2001 – 2024 年" },
    { label: "数据分辨率", value: "30m（损毁）/ 1km（驱动因素）" },
    { label: "核心数据源", value: "UMD Global Forest Change" },
  ],
  kpis: [
    {
      label: "累计森林损毁面积",
      value: "19,913.3",
      unit: "公顷",
      description:
        "2001–2024 年整个研究周期内的累计树冠流失总面积。",
      accentColor: "#ef4444",
    },
    {
      label: "森林损毁比例",
      value: "23.71%",
      description:
        "相较于 2000 年基线森林存量（83,973.27 公顷）的净减少比例。",
    },
    {
      label: "首要驱动因素",
      value: "永久性农业",
      description:
        "占全部损毁事件的 72.49%，表明商业化农业扩张是核心驱动机制。",
    },
  ],
  sections: [
    {
      heading: "背景与分析目标",
      paragraphs: [
        "凯伦西亚位于马托格罗索州东部，地处亚马孙雨林流域与塞拉多热带稀树草原的关键生态过渡带。独特的地理位置使其成为农业前沿扩张影响下环境演变最为剧烈的区域之一。",
        "本次评估旨在构建严谨的凯伦西亚树冠流失历史时空基线，识别主要空间驱动因素、年度峰值及潜在毁林模式。通过融合 UMD Global Forest Change 30 米森林损毁图层与世界资源研究所（WRI）全球森林损毁驱动数据集（1 千米），本分析有效区分了永久性农地转化、野火与轮垦耕作的影响。",
      ],
    },
  ],
  attributions: [
    "数据源：世界资源研究所（WRI）Global Forest Loss Drivers 数据集",
    "标称分辨率：1,111.95 米",
    "时间跨度：2001–2024 年",
    "分析日期：2026-05-11",
  ],
  createdAt: "2026-05-11T00:00:00Z",
};

export function createCentralParkHarvestedSession(): ChatAnalysisSession {
  return {
    id: CENTRAL_PARK_CHAT_ID,
    title: "纽约中央公园 2020 年夏季森林覆盖率分析",
    projectId: "56302d00-5ebb-425b-a602-954d052f7573",
    projectName: "个人工作区",
    roiName: "纽约中央公园 — 方形研究区（ROI）",
    roiPolygon: CENTRAL_PARK_ROI_POLYGON,
    layers: [CENTRAL_PARK_LAYER],
    reports: [CENTRAL_PARK_REPORT],
    messages: [
      {
        id: "abfea88e-f091-4b8e-8fd3-0e8ed239b3b3",
        role: "user",
        timestamp: "11:15",
        createdAt: "2026-12-03T11:15:00Z",
        text: "纽约中央公园 2020 年夏季的森林覆盖率是多少？",
      },
      {
        id: "1a103ce0-f496-4f22-ac4b-4a0a984cd9a6",
        role: "assistant",
        timestamp: "11:15",
        createdAt: "2026-12-03T11:16:00Z",
        text: "基于 Dynamic World 土地覆盖分类结果，2020 年夏季纽约中央公园周边分析区域的林地/乔木覆盖占比（最接近“森林”的地类）为 12.92%。",
        narrative: {
          status: "completed",
          workedLabel: "耗时 1 分 44 秒",
          elapsedSeconds: 104,
          plan: [
            {
              id: "roi",
              label: "围绕纽约中央公园创建研究区（ROI）",
              status: "completed",
            },
            {
              id: "lc",
              label: "绘制纽约中央公园 2020 年夏季土地覆盖图",
              status: "completed",
            },
          ],
          commentary:
            "首先，我将围绕纽约中央公园创建研究区（ROI）；接下来绘制该区域 2020 年夏季的土地覆盖分布图。",
          tools: [
            {
              id: "tooluse_yWGIuuX26b8m0wxOX9lE16",
              label: "绘制纽约中央公园 2020 年夏季土地覆盖图",
              icon: "globe",
            },
          ],
          defaultExpanded: false,
        },
        introParagraph:
          "基于 Dynamic World 土地覆盖分类结果，2020 年夏季纽约中央公园周边分析区域的**林地/乔木覆盖占比（最接近“森林”的地类）为 12.92%**。",
        tableLead:
          "土地覆盖明细（研究区内有效像元占比）：",
        table: CENTRAL_PARK_TABLE,
        contextHeading: "关键解读：",
        contextBullets: [
          {
            bold: "建设用地是占比最高的地类。",
            text: "这对于公园本身而言偏高，说明当前分析区域延伸到了周边的曼哈顿街区与建筑群。请在地图上查看研究区轮廓；若将边界严格限定在公园内部，乔木覆盖占比将明显高于 12.92%。",
          },
          {
            bold: "“林地/乔木”代表广义树冠覆盖，",
            text: "涵盖森林、林地及城市公园树冠，而非严格生态学意义上的森林定义。",
          },
          {
            text: "本次合成使用了 **22 景 Sentinel-2 影像**，平均分类置信度为 **0.6754**（0–1 区间），属于中等置信水平。",
          },
        ],
        chart: CENTRAL_PARK_CHART,
        closingParagraph:
          "土地覆盖图层已加载至右侧地图并支持导出下载。如果您希望获取仅限公园边界内部的精确统计，我可以按公园轮廓重新运行分析。",
        attributions: [
          "数据集：Google Dynamic World V1",
          "数据源：Sentinel-2 L1C / Dynamic World",
          "服务提供方：Chat2Geo",
          "许可协议：CC-BY-4.0",
        ],
        artifacts: [
          {
            id: "artifact-central-park-lulc",
            kind: "raster",
            title:
              "土地利用/覆盖（LULC）— 纽约中央公园 2020 年夏季土地覆盖图",
            subtitle: "点击在地图中查看",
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

const normalizeProjectName = (name?: string) =>
  !name || name === "Personal Workspace" ? "个人工作区" : name;

const normalizeSessionTitle = (title?: string) =>
  !title || title === "New Analysis" ? "新分析" : title;

export const useChatAnalysisStore = create<ChatAnalysisStoreState>((set, get) => ({
  sessions: {},
  activeReportId: null,
  focusedLayerId: null,
  activeStreamingChatId: null,

  getSession: (chatId) => get().sessions[chatId],

  ensureSession: (chatId, projectId = "56302d00-5ebb-425b-a602-954d052f7573", projectName = "个人工作区") => {
    const existing = get().sessions[chatId];
    if (existing) return existing;
    const created: ChatAnalysisSession = {
      id: chatId,
      title: "新分析",
      projectId,
      projectName: normalizeProjectName(projectName),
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
        [session.id]: {
          ...session,
          title: normalizeSessionTitle(session.title),
          projectName: normalizeProjectName(session.projectName),
        },
      },
    })),
  removeSession: (chatId) =>
    set((state) => {
      const next = { ...state.sessions };
      delete next[chatId];
      return { sessions: next };
    }),
}));
