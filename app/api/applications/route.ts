import { requireActor } from "@/lib/auth";
import { api, HttpError, readJson } from "@/lib/http";
import { travelDraft, applicationStatus } from "@/lib/schemas/travel";
import { createTravel, listApplications, pageNumber } from "@/lib/services/applications";

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    const query = new URL(request.url).searchParams;
    const status = query.get("status");
    const parsed = status === null ? undefined : applicationStatus.safeParse(status);
    if (parsed && !parsed.success) throw new HttpError(400, "INVALID_INPUT", "申请状态无效。");
    return Response.json(await listApplications(actor, pageNumber(query.get("page")), "visible", parsed?.data));
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    return Response.json(await createTravel(actor.id, await readJson(request, travelDraft)), { status: 201 });
  });
}
