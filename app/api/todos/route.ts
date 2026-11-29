import { requireActor } from "@/lib/auth";
import { api } from "@/lib/http";
import { listAssignments, pageNumber } from "@/lib/services/applications";

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    return Response.json(await listAssignments(actor, pageNumber(new URL(request.url).searchParams.get("page")), false));
  });
}
