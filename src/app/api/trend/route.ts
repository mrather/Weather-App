import { NextRequest, NextResponse } from "next/server";
import { generateTrendNarrative } from "@/lib/openai";
import type { DailyWeather } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const days: DailyWeather[] = body?.days;
    const locationLabel: string = body?.locationLabel || "your location";

    if (!Array.isArray(days) || days.length === 0) {
      return NextResponse.json(
        { error: "days (weather data array) is required." },
        { status: 400 }
      );
    }

    const result = await generateTrendNarrative(locationLabel, days);
    return NextResponse.json(result);
    console.log('result', result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
