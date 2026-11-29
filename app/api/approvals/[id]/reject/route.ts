import { requireActor } from "@/lib/auth";
import { api, readJson, routeId } from "@/lib/http";
import { rejection } from "@/lib/schemas/travel";
import { actOnAssignment } from "@/lib/services/workflow";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    const input = await readJson(request, rejection);
    await actOnAssignment(actor.id, await routeId(context), false, input.comment);
    return new Response(null, { status: 204 });
  });
}
