import { NextResponse } from "next/server";
import { handleLabel } from "@/lib/handlers/label";

export async function GET(req: Request) {
  const r = await handleLabel(new URL(req.url).searchParams.get("ingredient") || "");
  return NextResponse.json(r.json, { status: r.status, headers: r.status === 200 ? { "Cache-Control": "public, s-maxage=604800" } : {} });
}
