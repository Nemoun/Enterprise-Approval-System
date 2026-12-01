import { requireActor } from "@/lib/auth";
import { api, checkOrigin, routeId } from "@/lib/http";
import { id } from "@/lib/schemas/accounts";
import { detachFile } from "@/lib/services/files";
import { missing } from "@/lib/services/workflow";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    const app = id.safeParse(new URL(request.url).searchParams.get("applicationId"));
    if (!app.success) missing();
    await detachFile(actor.id, app.data, await routeId(context));
    return new Response(null, { status: 204 });
  });
}
