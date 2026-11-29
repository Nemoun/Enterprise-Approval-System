import { requireActor } from "@/lib/auth";
import { api, checkOrigin, readJson, routeId } from "@/lib/http";
import { travelDraft } from "@/lib/schemas/travel";
import { applicationDetail, editTravel } from "@/lib/services/applications";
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
    await editTravel(actor.id, await routeId(context), await readJson(request, travelDraft));
    return new Response(null, { status: 204 });
  });
}

export async function DELETE(request: Request, context: Context) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    await editTravel(actor.id, await routeId(context));
    return new Response(null, { status: 204 });
  });
}
