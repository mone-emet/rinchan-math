import { NextResponse } from "next/server";
import { readProgress, writeProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { progress, updatedAt } = await readProgress();
    return NextResponse.json({ progress, updatedAt });
  } catch (error) {
    const message = error instanceof Error ? error.message : "記録を読み込めませんでした";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 1_000_000) {
      return NextResponse.json({ error: "記録が大きすぎます" }, { status: 413 });
    }
    let body: { progress?: unknown };
    try {
      body = JSON.parse(raw) as { progress?: unknown };
    } catch {
      return NextResponse.json({ error: "記録の形式が正しくありません" }, { status: 400 });
    }
    if (!body.progress || typeof body.progress !== "object" || Array.isArray(body.progress)) {
      return NextResponse.json({ error: "記録の形式が正しくありません" }, { status: 400 });
    }
    await writeProgress(body.progress);
    return NextResponse.json({ saved: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "記録を保存できませんでした";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
