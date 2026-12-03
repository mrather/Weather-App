import { NextRequest, NextResponse } from "next/server";
import { runTrendAgent } from "@/lib/ai/agent";
import type { DailyWeather, TrendRequestLocation } from "@/lib/types";

export const runtime = "nodejs"; // RAG index + training log use the filesystem

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const days: DailyWeather[] = body?.days;
    const locationLabel: string = body?.locationLabel || "your location";
    const location: TrendRequestLocation | undefined =
      typeof body?.location?.latitude === "number" && typeof body?.location?.longitude === "number"
        ? {
            latitude: body.location.latitude,
            longitude: body.location.longitude,
            countryCode: String(body.location.countryCode ?? ""),
          }
        : undefined;

    if (!Array.isArray(days) || days.length === 0) {
      return NextResponse.json({ error: "days (weather data array) is required." }, { status: 400 });
    }

    const result = await runTrendAgent({
      locationLabel,
      days,
      location,
      source: typeof body?.source === "string" ? body.source : undefined,
      skill: body?.skill,
      question: typeof body?.question === "string" ? body.question.slice(0, 300) : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
