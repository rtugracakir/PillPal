import { NextResponse } from "next/server";
import { hasAiKey } from "@/lib/anthropic";

export async function GET() {
  return NextResponse.json({ ai: hasAiKey() });
}
