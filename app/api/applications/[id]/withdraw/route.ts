import { requireActor } from "@/lib/auth";
import { api, readJson, routeId } from "@/lib/http";
import { withdrawal } from "@/lib/schemas/travel";
import { withdraw } from "@/lib/services/workflow";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    const input = await readJson(request, withdrawal);
    await withdraw(actor.id, await routeId(context), input.revision);
    return new Response(null, { status: 204 });
  });
}
