import { requireActor } from "@/lib/auth";
import { api, checkOrigin, readJson, routeId } from "@/lib/http";
import { applicationDraft } from "@/lib/schemas/finance";
import { applicationDetail, editApplication } from "@/lib/services/applications";
import { missing } from "@/lib/services/workflow";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return api(async () => {
    const actor = await requireActor();
    const detail = await applicationDetail(actor, await routeId(context));
    if (!detail) missing();
    return Response.json(detail);
  });
}

export async function PUT(request: Request, context: Context) {
  return api(async () => {
    const actor = await requireActor();
    await editApplication(actor.id, await routeId(context), await readJson(request, applicationDraft));
    return new Response(null, { status: 204 });
  });
}

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    await editApplication(actor.id, await routeId(context));
    return new Response(null, { status: 204 });
  });
}
