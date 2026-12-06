import { requireActor } from "@/lib/auth";
import { api, HttpError, readJson } from "@/lib/http";
import { applicationDraft } from "@/lib/schemas/finance";
import { applicationQuery } from "@/lib/schemas/query";
import { createApplication, listApplications } from "@/lib/services/applications";

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    const parsed = applicationQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "INVALID_FILTER", "申请筛选参数无效。");
    return Response.json(await listApplications(actor, parsed.data));
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    return Response.json(await createApplication(actor.id, await readJson(request, applicationDraft)), { status: 201 });
  });
}
