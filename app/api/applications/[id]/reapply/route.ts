import { requireActor } from "@/lib/auth";
import { api, checkOrigin, routeId } from "@/lib/http";
import { reapply } from "@/lib/services/applications";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    return Response.json(await reapply(actor.id, await routeId(context)), { status: 201 });
  });
}
