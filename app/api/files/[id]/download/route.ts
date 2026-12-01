import { requireActor } from "@/lib/auth";
import { api, routeId } from "@/lib/http";
import { id } from "@/lib/schemas/accounts";
import { fileResponse } from "@/lib/services/files";
import { missing } from "@/lib/services/workflow";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await requireActor();
    const scope = new URL(request.url).searchParams.get("applicationId");
    const app = scope === null ? undefined : id.safeParse(scope);
    if (app && !app.success) missing();
    return fileResponse(actor, await routeId(context), "attachment", app?.data);
  });
}
