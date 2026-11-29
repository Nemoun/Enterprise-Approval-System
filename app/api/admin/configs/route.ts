import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { thresholdChange, toCents, travelThresholdKey } from "@/lib/schemas/travel";
import { updateTravelThreshold } from "@/lib/services/admin";
import { threshold } from "@/lib/services/workflow";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    return Response.json({ travelThresholdCents: Number(await threshold()) });
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    const input = await readJson(request, thresholdChange);
    await updateTravelThreshold(actor.id, toCents(input.travelThreshold), travelThresholdKey);
    return new Response(null, { status: 204 });
  });
}
