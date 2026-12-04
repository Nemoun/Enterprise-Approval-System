import { requireActor } from "@/lib/auth";
import { api, readJson, routeId } from "@/lib/http";
import { templateEnable } from "@/lib/schemas/templates";
import { enableTemplate } from "@/lib/services/templates";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor(true);
    const body = await readJson(request, templateEnable);
    await enableTemplate(actor.id, await routeId(context), body.enabled);
    return new Response(null, { status: 204 });
  });
}
