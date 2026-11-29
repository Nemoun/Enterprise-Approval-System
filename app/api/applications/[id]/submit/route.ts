import { requireActor } from "@/lib/auth";
import { api, checkOrigin, routeId } from "@/lib/http";
import { submitTravel } from "@/lib/services/workflow";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    await submitTravel(actor.id, await routeId(context));
    return new Response(null, { status: 204 });
  });
}
