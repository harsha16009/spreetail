import { NextResponse } from "next/server";
import { prisma } from "../../../lib/prisma";

export async function GET() {
  try {
    const importLogs = await prisma.importLog.findMany({
      include: {
        anomalies: {
          orderBy: { createdAt: "asc" }
        }
      },
      orderBy: { date: "desc" }
    });

    return NextResponse.json(importLogs);
  } catch (error: any) {
    console.error("Failed to fetch import reports:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
