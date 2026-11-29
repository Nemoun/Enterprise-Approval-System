import { requireActor } from "@/lib/auth";
import { api, HttpError, readJson } from "@/lib/http";
import { userChange } from "@/lib/schemas/accounts";
import { changeUser, listUsers } from "@/lib/services/admin";

export async function GET(request: Request) {
  return api(async () => {
    await requireActor(true);
    const query = new URL(request.url).searchParams;
    const page = Number(query.get("page") ?? "1");
    const pageSize = Number(query.get("pageSize") ?? "20");
    if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new HttpError(400, "INVALID_PAGE", "分页参数无效。");
    }
    return Response.json(await listUsers(page, pageSize));
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    await changeUser(actor.id, await readJson(request, userChange));
    return new Response(null, { status: 204 });
  });
}
