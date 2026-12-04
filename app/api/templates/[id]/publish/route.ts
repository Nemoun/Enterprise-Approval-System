import { requireActor } from "@/lib/auth";
import { api, readJson, routeId } from "@/lib/http";
import { templatePublish } from "@/lib/schemas/templates";
import { publishTemplate } from "@/lib/services/templates";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor(true);
    const body = await readJson(request, templatePublish);
    await publishTemplate(actor.id, await routeId(context), body.versionId, body.revision);
    return new Response(null, { status: 204 });
  });
}
