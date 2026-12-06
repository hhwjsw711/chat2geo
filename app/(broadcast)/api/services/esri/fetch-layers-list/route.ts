import { NextRequest, NextResponse } from "next/server";
import { resolveRequestContext } from "@/lib/backend/auth";
import { enforceRateLimit } from "@/lib/backend/api-response";

export async function GET(req: NextRequest) {
  const ctx = await resolveRequestContext(req);
  if (!ctx) {
    return NextResponse.json({ error: "未登录，请先完成身份认证" }, { status: 401 });
  }
  const rateLimited = enforceRateLimit(ctx.userId);
  if (rateLimited) return rateLimited;

  const accessToken = req.cookies.get("arcgis_access_token")?.value;

  if (!accessToken) {
    return NextResponse.json(
      {
        error: "未找到访问令牌，请先完成 ArcGIS 授权登录。",
      },
      { status: 401 }
    );
  }

  const encodedToken = encodeURIComponent(accessToken);
  const portalUrl = `https://www.arcgis.com/sharing/rest/portals/self?f=json&token=${encodedToken}`;

  try {
    const portalResponse = await fetch(portalUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    const portalData = await portalResponse.json();

    if (!portalResponse.ok) {
      throw new Error("获取组织 ID 失败");
    }
    const orgId = typeof portalData.id === "string" ? portalData.id : "";
    if (!orgId) {
      throw new Error("未在门户数据中找到组织 ID");
    }

    const q = encodeURIComponent(`orgid:${orgId} (type:"Feature Service")`);
    const searchUrl = `https://www.arcgis.com/sharing/rest/search?q=${q}&f=json&token=${encodedToken}`;
    const servicesResponse = await fetch(searchUrl, {
      signal: AbortSignal.timeout(15_000),
    });

    if (!servicesResponse.ok) {
      throw new Error(
        `从 ArcGIS 获取服务列表失败：${servicesResponse.statusText}`
      );
    }

    const servicesData = await servicesResponse.json();

    return NextResponse.json(servicesData);
  } catch (error) {
    console.error("Error fetching layers or feature services:", error);
    return NextResponse.json(
      { error: "获取 ArcGIS 服务列表或组织信息失败" },
      { status: 500 }
    );
  }
}
