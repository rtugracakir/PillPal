import { NextResponse } from "next/server";
import { serverAsk } from "@/lib/anthropic";

export async function GET() {
  return NextResponse.json({ ai: serverAsk() !== null, server: true });
}
