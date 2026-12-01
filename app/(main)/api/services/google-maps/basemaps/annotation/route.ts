import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Tianditu annotation overlay tiles (cia_w layer: Chinese labels on satellite imagery)
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return NextResponse.json({ error: "Unauthenticated!" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const x = searchParams.get("x");
  const y = searchParams.get("y");
  const z = searchParams.get("z");
  const TIANDITU_KEY = process.env.TIANDITU_KEY;

  if (!TIANDITU_KEY) {
    return NextResponse.json(
      { error: "Tianditu API key is not configured" },
      { status: 500 }
    );
  }

  if (!x || !y || !z) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  // Spread requests across Tianditu tile subdomains (t0-t7)
  const subdomain =
    (parseInt(x, 10) + parseInt(y, 10) + parseInt(z, 10)) % 8;
  const tileUrl = `https://t${subdomain}.tianditu.gov.cn/cia_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cia&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${TIANDITU_KEY}`;
  return NextResponse.redirect(tileUrl);
}
