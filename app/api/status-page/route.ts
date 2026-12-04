import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    available: true,
    checkedAt: new Date().toISOString(),
    notices: [],
  });
}
