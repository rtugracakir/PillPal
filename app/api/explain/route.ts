import { NextResponse } from "next/server";
import { serverAsk } from "@/lib/anthropic";
import { handleExplain } from "@/lib/handlers/explain";

export async function POST(req: Request) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const r = await handleExplain(body, serverAsk());
  return NextResponse.json(r.json, { status: r.status });
}
