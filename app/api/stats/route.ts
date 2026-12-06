import { requireActor } from "@/lib/auth";
import { api, HttpError } from "@/lib/http";
import { statsQuery } from "@/lib/schemas/query";
import { statistics } from "@/lib/services/stats";

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    const parsed = statsQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "INVALID_FILTER", "统计筛选参数无效。");
    return Response.json(await statistics(actor, parsed.data), { headers: { "Cache-Control": "private, no-store" } });
  });
}
