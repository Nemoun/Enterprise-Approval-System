import { logout, requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { profile } from "@/lib/schemas/accounts";
import { editProfile } from "@/lib/services/users";

export async function GET() {
  return api(async () => Response.json(await requireActor(), { headers: { "Cache-Control": "no-store" } }));
}

export async function PATCH(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    if (actor.status !== "ACTIVE") return Response.json({ error: { code: "READ_ONLY", message: "当前账号只能查看个人资料。" } }, { status: 403 });
    const result = await editProfile(actor.id, await readJson(request, profile));
    if (result.signedOut) await logout();
    return Response.json(result);
  });
}
