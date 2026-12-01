import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { purchaseThresholdKey } from "@/lib/schemas/finance";
import { thresholdChange, toCents, travelThresholdKey } from "@/lib/schemas/travel";
import { updateThreshold } from "@/lib/services/admin";
import { threshold } from "@/lib/services/workflow";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    const [travel, purchase] = await Promise.all([threshold(), threshold(undefined, "PURCHASE")]);
    return Response.json({ travelThresholdCents: Number(travel), purchaseThresholdCents: Number(purchase) });
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    const input = await readJson(request, thresholdChange);
    if ("travelThreshold" in input) await updateThreshold(actor.id, toCents(input.travelThreshold), travelThresholdKey);
    else await updateThreshold(actor.id, toCents(input.purchaseThreshold), purchaseThresholdKey);
    return new Response(null, { status: 204 });
  });
}
