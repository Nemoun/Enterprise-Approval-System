import { requireActor } from "@/lib/auth";
import { api, HttpError, readJson, routeId } from "@/lib/http";
import { templateEdit } from "@/lib/schemas/templates";
import { availableTemplate, managedTemplate, saveTemplate } from "@/lib/services/templates";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  return api(async () => {
    const manage = new URL(request.url).searchParams.get("manage") === "1";
    const actor = await requireActor(manage);
    const id = await routeId(context);
    const result = manage ? await managedTemplate(id) : await availableTemplate(actor, id);
    if (!result) throw new HttpError(404, "TEMPLATE_NOT_FOUND", "未找到可用的流程模板。");
    return Response.json(result);
  });
}

export async function PUT(request: Request, context: Context) {
  return api(async () => {
    const actor = await requireActor(true);
    await saveTemplate(actor.id, await routeId(context), await readJson(request, templateEdit));
    return new Response(null, { status: 204 });
  });
}
