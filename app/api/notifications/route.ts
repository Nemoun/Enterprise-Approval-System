import { requireActor } from "@/lib/auth";
import { api } from "@/lib/http";
import { pageNumber } from "@/lib/services/applications";
import { notifications } from "@/lib/services/notifications";

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    return Response.json(await notifications(actor.id, pageNumber(new URL(request.url).searchParams.get("page"))));
  });
}
