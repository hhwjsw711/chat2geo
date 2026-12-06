import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";

const ALLOWED_ARCGIS_HOST = /(^|\.)(arcgis\.com|arcgisonline\.com|esri\.com)$/i;

function validateArcgisLayerUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!ALLOWED_ARCGIS_HOST.test(parsed.hostname)) return null;
    // Strip trailing slashes and disallow query injection in base URL
    if (parsed.search || parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "未登录，请先完成身份认证" }, { status: 401 });
  }

  const token = req.cookies.get("arcgis_access_token")?.value;
  if (!token) {
    return NextResponse.json(
      { error: "缺少 ArcGIS 访问令牌" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const rawLayerUrl = searchParams.get("layerUrl");
  if (!rawLayerUrl) {
    return NextResponse.json(
      { error: "缺少图层地址（layerUrl）" },
      { status: 400 }
    );
  }

  const validatedUrl = validateArcgisLayerUrl(rawLayerUrl);
  if (!validatedUrl) {
    return NextResponse.json(
      {
        error:
          "layerUrl 无效：仅允许使用 HTTPS 的 ArcGIS Online / Esri 服务端点（*.arcgis.com、*.arcgisonline.com、*.esri.com）。",
      },
      { status: 400 }
    );
  }

  try {
    const cleanBase = validatedUrl.toString().replace(/\/+$/, "");
    const queryUrl = `${cleanBase}/0/query?f=pgeojson&where=1=1`;
    const response = await fetch(queryUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `导入图层失败：${response.statusText}` },
        { status: 502 }
      );
    }

    const layerData = await response.json();
    return NextResponse.json(layerData);
  } catch (error) {
    console.error("Error importing AGOL layer:", error);
    return NextResponse.json(
      { error: "导入图层失败" },
      { status: 500 }
    );
  }
}
