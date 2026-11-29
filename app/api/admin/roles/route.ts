import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { roleEdit } from "@/lib/schemas/accounts";
import { editRole, listRoles } from "@/lib/services/admin";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    return Response.json(await listRoles());
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    await editRole(actor.id, await readJson(request, roleEdit));
    return new Response(null, { status: 204 });
  });
}
