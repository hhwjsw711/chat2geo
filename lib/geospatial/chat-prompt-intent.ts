import type { AnalysisTypeId } from "./analysis-engine";

export function detectAnalysisType(prompt: string): AnalysisTypeId {
  const p = prompt.toLowerCase();
  if (/weather\s*forecast|7[- ]?day|14[- ]?day|next\s+week.*weather|tomorrow.*weather|\bweather\b|\bforecast\b|天气预报|未来.*天气|降雨预报|天气|预报/.test(p)) {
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
  if (/remote\s*sensing\s*flood|flood\s*extent|surface\s*water|inundat|submerg|floodplain|\bflood(?:s|ing)?\b|洪水范围|地表水|洪水|洪涝|内涝|淹没/.test(p)) {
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

export function hasExplicitAnalysisIntent(prompt: string): boolean {
  const p = prompt.toLowerCase();
  return /land\s*cover|\blulc\b|dynamic\s*world|urban\s*heat|\buhi\b|\blst\b|surface\s*temp|\btemp(?:erature)?\b|\bheat\b|air\s*quality|pollution|pm2\.?5|pm10|\baqi\b|\bno2\b|climate|precip|\brain\b|drought|storm|\bwind\b|weather|forecast|7[- ]?day|14[- ]?day|flood|inundat|submerg|wildfire|bushfire|fire\s*risk|deforest|forest\s*loss|tree\s*cover|\btrees?\b|\bcanopy\b|\bcrop(?:s)?\b|restoration|reforest|greening|vegetation|ndvi|ndmi|physical\s*risk|multi[- ]?hazard|tcfd|footprint|perimeter|spatial\s*profile|change|compare|vs\.?\s*20\d{2}|analyze|analyse|monitor|assess|screen|detect|map\s+the|土地覆盖|地类|热岛|地表温度|高温|空气质量|雾霾|气候|降雨|降水|干旱|风暴|天气|预报|洪水|洪涝|内涝|淹没|野火|山火|火险|森林覆盖|林地覆盖|森林损失|毁林|生态恢复|植被|冠层|农作物|树木|物理风险|面积|周长|变化|对比|分析一下|监测一下|评估一下|帮我分析|帮我查|查看.*地图/.test(
    p
  );
}

export function isConceptualOrGreetingPrompt(
  prompt: string,
  extractedLocation?: string
): boolean {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();
  if (
    /^(hi|hello|hey|yo|good\s+(morning|afternoon|evening)|thanks|thank\s+you|bye|goodbye|ok|okay|你好|您好|嗨|哈喽|早上好|下午好|晚上好|谢谢|感谢|再见)[!！.。,，?？\s]*$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (
    /^(?:(?:can\s+you|could\s+you|please)\s+)?(what\s+can\s+you\s+do|who\s+are\s+you|how\s+do\s+i\s+use|help|capabilities|你能做什么|你可以做什么|你是谁|怎么用|使用说明|有什么功能|支持哪些分析)/i.test(
      lower
    )
  ) {
    return true;
  }
  if (
    !extractedLocation &&
    !/\b(percentage|share|area|20\d{2}|in\s+(?:this|my|the)\s+(?:area|region|roi)|for\s+(?:this|my|the)\s+(?:area|region|roi)|当前区域|所选区域)\b/i.test(
      lower
    ) &&
    /(?:^(?:(?:can\s+you|could\s+you|please|help\s+me)\s+)?(?:what\s+is|what\s+does|explain|define|how\s+does|why\s+does|difference\s+between|tell\s+me\s+about|什么是|解释一下|介绍一下|请问.*是什么)|\bwhat\s+is\s+(?:ndvi|ndmi|evi|lulc|uhi|hand|lst|dynamic\s+world|sentinel|landsat|copernicus|firms|era5)\b)/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

const ENGLISH_STOP_PHRASES = new Set([
  "the",
  "this",
  "that",
  "my",
  "our",
  "your",
  "region",
  "area",
  "roi",
  "map",
  "analysis",
  "report",
  "data",
  "layer",
  "summer",
  "winter",
  "spring",
  "fall",
  "autumn",
  "year",
  "years",
  "month",
  "months",
  "week",
  "days",
  "time",
  "detail",
  "chinese",
  "english",
  "metric",
  "imperial",
  "land cover",
  "urban heat",
  "urban heat island",
  "air quality",
  "climate risk",
  "flood risk",
  "wildfire risk",
  "forest loss",
  "vegetation",
  "physical risk",
  "weather forecast",
  "dynamic world",
  "sentinel",
  "landsat",
]);

const CHINESE_LOCATION_STOP_PHRASES = new Set([
  "研究区",
  "兴趣区",
  "目标区",
  "分析区",
  "当前区",
  "所选区",
  "城市",
  "都市",
  "市区",
  "城区",
  "郊区",
  "山区",
  "林区",
  "农区",
  "灾区",
  "热岛",
  "城市热岛",
  "风险区",
  "高风险区",
  "淹没区",
  "缓冲区",
  "保护区",
  "森林",
  "区域",
  "地区",
  "这个",
  "该",
  "当前",
  "所选",
  "上述",
  "一下",
  "目前",
  "今年",
  "去年",
  "最近",
  "全国",
  "全球",
  "本地",
  "当地",
  "土地",
  "地表",
  "植被",
  "气候",
  "环境",
  "生态",
  "空间",
]);

export function extractLocationFromPrompt(prompt: string): string | undefined {
  // Strip unreplaced template placeholders such as [@研究区] or [@your-region]
  const cleanedPrompt = prompt.replace(/\[@[^\]]+\]/g, " ");

  // 1. Check explicit coordinate pair first (e.g. "40.7825, -73.966")
  const coordMatch = cleanedPrompt.match(/\b(-?\d{1,2}\.\d{2,})\s*,\s*(-?\d{1,3}\.\d{2,})\b/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return `${coordMatch[1]}, ${coordMatch[2]}`;
    }
  }

  // 2. Known global & major Chinese places
  const knownPatterns: Array<[RegExp, string]> = [
    [/central\s+park|中央公园/i, "Central Park, New York"],
    [/quer[êe]ncia/i, "Querência, Mato Grosso, Brazil"],
    [/amazon|亚马逊/i, "Manaus, Amazonas, Brazil"],
    [/new\s+york(?:\s+city)?|\bnyc\b|纽约/i, "New York City"],
    [/san\s+francisco|旧金山/i, "San Francisco"],
    [/los\s+angeles|洛杉矶/i, "Los Angeles"],
    [/chicago|芝加哥/i, "Chicago"],
    [/seattle|西雅图/i, "Seattle"],
    [/miami|迈阿密/i, "Miami"],
    [/houston|休斯顿/i, "Houston"],
    [/phoenix|菲尼克斯|凤凰城/i, "Phoenix"],
    [/北京|beijing/i, "Beijing"],
    [/上海|shanghai/i, "Shanghai"],
    [/深圳|shenzhen/i, "Shenzhen"],
    [/广州|guangzhou/i, "Guangzhou"],
    [/杭州|hangzhou/i, "Hangzhou"],
    [/成都|chengdu/i, "Chengdu"],
    [/武汉|wuhan/i, "Wuhan"],
    [/南京|nanjing/i, "Nanjing"],
    [/重庆|chongqing/i, "Chongqing"],
    [/西安|xi'?an/i, "Xi'an"],
    [/苏州|suzhou/i, "Suzhou"],
    [/天津|tianjin/i, "Tianjin"],
    [/长沙|changsha/i, "Changsha"],
    [/青岛|qingdao/i, "Qingdao"],
    [/厦门|xiamen/i, "Xiamen"],
    [/昆明|kunming/i, "Kunming"],
    [/拉萨|lhasa/i, "Lhasa"],
    [/哈尔滨|harbin/i, "Harbin"],
    [/沈阳|shenyang/i, "Shenyang"],
    [/郑州|zhengzhou/i, "Zhengzhou"],
    [/济南|jinan/i, "Jinan"],
    [/合肥|hefei/i, "Hefei"],
    [/福州|fuzhou/i, "Fuzhou"],
    [/乌鲁木齐|urumqi/i, "Urumqi"],
    [/大理|dali/i, "Dali, Yunnan"],
    [/三亚|sanya/i, "Sanya"],
    [/台北|taipei/i, "Taipei"],
    [/香港|hong\s+kong/i, "Hong Kong"],
    [/澳门|macau|macao/i, "Macau"],
    [/东京|tokyo/i, "Tokyo"],
    [/大阪|osaka/i, "Osaka"],
    [/首尔|seoul/i, "Seoul"],
    [/新加坡|singapore/i, "Singapore"],
    [/曼谷|bangkok/i, "Bangkok"],
    [/雅加达|jakarta/i, "Jakarta"],
    [/孟买|mumbai/i, "Mumbai"],
    [/新德里|delhi/i, "New Delhi"],
    [/迪拜|dubai/i, "Dubai"],
    [/伦敦|london/i, "London"],
    [/巴黎|paris/i, "Paris"],
    [/柏林|berlin/i, "Berlin"],
    [/马德里|madrid/i, "Madrid"],
    [/罗马|rome/i, "Rome"],
    [/阿姆斯特丹|amsterdam/i, "Amsterdam"],
    [/悉尼|sydney/i, "Sydney"],
    [/墨尔本|melbourne/i, "Melbourne"],
    [/奥克兰|auckland/i, "Auckland"],
    [/渥太华|ottawa/i, "Ottawa"],
    [/多伦多|toronto/i, "Toronto"],
    [/温哥华|vancouver/i, "Vancouver"],
    [/圣保罗|s[ãa]o\s+paulo/i, "São Paulo"],
    [/开罗|cairo/i, "Cairo"],
    [/内罗毕|nairobi/i, "Nairobi"],
    [/拉各斯|lagos/i, "Lagos"],
    [/开普敦|cape\s+town/i, "Cape Town"],
  ];
  for (const [re, canonical] of knownPatterns) {
    if (re.test(cleanedPrompt)) return canonical;
  }

  // 3. Generic Chinese place extraction (administrative / geographic suffixes or "在<地名>的/进行...")
  // Strip domain/metric phrases containing geographic suffix characters (城市热岛/森林覆盖率/研究区...)
  const zhForLocation = cleanedPrompt
    .replace(/城市热岛(?:效应)?/g, " ")
    .replace(/热岛(?:效应)?/g, " ")
    .replace(/森林(?:覆盖率?|损失|砍伐|面积|变化|火险)/g, " ")
    .replace(/(?:高)?风险区|淹没区|缓冲区|研究区域?|兴趣区域?|目标区域?|分析区域?/g, " ");

  const zhSuffixMatches = Array.from(
    zhForLocation.matchAll(
      /([\u4e00-\u9fff]{2,8}(?:市|省|自治区|特别行政区|区|县|州|盟|旗|新区|湾|湖|河|江|山|岛|公园|平原|流域|盆地|湿地|保护区|森林))/g
    )
  );
  for (const match of zhSuffixMatches) {
    if (!match[1]) continue;
    const cand = match[1]
      .replace(/^.*的/, "")
      .replace(/^(?:分析|统计|查看|评估|监测|检测|预测|查询|在|对|关于|帮我|请)+/, "")
      .replace(/^(?:年|春季|夏季|秋季|冬季|夏天|冬天|年度|今年|去年|最近|目前|当前|过去|未来)+/, "")
      .trim();
    if (
      cand.length >= 2 &&
      !CHINESE_LOCATION_STOP_PHRASES.has(cand) &&
      !/^(?:研究|兴趣|目标|分析|当前|所选|上述|高风险|风险|淹没|缓冲|核心|示范|测试|热点)(?:区|区域)$/.test(
        cand
      ) &&
      !/^(?:生态|自然|重点)?保护区$/.test(cand)
    ) {
      return cand;
    }
  }
  const zhPrepMatch = zhForLocation.match(
    /(?:分析|查看|评估|监测|预测|在|关于)\s*([\u4e00-\u9fff]{2,6})(?:地区|区域)?(?:的|近|过去|20\d{2}|未来|土地|热岛|空气|气候|洪水|洪涝|野火|森林|植被|天气|物理风险|面积|变化)/
  );
  if (zhPrepMatch && zhPrepMatch[1]) {
    const cand = zhPrepMatch[1].trim();
    if (cand.length >= 2 && !CHINESE_LOCATION_STOP_PHRASES.has(cand)) {
      return cand;
    }
  }

  // 4. Generic English preposition extraction (iterate all matches so "of Urban Heat in Kyoto" yields "Kyoto")
  const enTitleMatches = Array.from(
    cleanedPrompt.matchAll(
      /(?:\bin\b|\bfor\b|\baround\b|\bover\b|\bof\b|\bnear\b|\bat\b)\s+([A-Z][a-zA-Z\-']+(?:\s+[A-Z][a-zA-Z\-']+){0,3}(?:,\s*[A-Z][a-zA-Z\s]+)?)/g
    )
  );
  for (const match of enTitleMatches) {
    if (!match[1]) continue;
    const candidate = match[1]
      .replace(
        /\b(Summer|Winter|Spring|Fall|Autumn|January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
        ""
      )
      .trim()
      .replace(/[,.;!?]+$/, "");
    if (candidate.length >= 3 && !ENGLISH_STOP_PHRASES.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  const enLowerMatches = Array.from(
    cleanedPrompt.matchAll(
      /(?:\bin\b|\bfor\b|\baround\b|\bover\b|\bnear\b)\s+([a-z][a-z\-']{2,}(?:\s+[a-z][a-z\-']{2,}){0,2})(?:\s+(?:from|between|during|in\s+20\d{2}|20\d{2}|for\s+the|over\s+the|with|and|vs)|[,.;!?]|$)/gi
    )
  );
  for (const match of enLowerMatches) {
    if (!match[1]) continue;
    const candidate = match[1]
      .replace(
        /\b(the|a|an|this|that|my|our|summer|winter|spring|fall|autumn|last|next|past|current|recent)\b/gi,
        ""
      )
      .trim()
      .replace(/[,.;!?]+$/, "");
    if (candidate.length >= 3 && !ENGLISH_STOP_PHRASES.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return undefined;
}
