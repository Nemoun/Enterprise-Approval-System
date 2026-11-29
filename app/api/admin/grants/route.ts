import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { grant, revokeGrant } from "@/lib/schemas/accounts";
import { changeGrant, listGrants } from "@/lib/services/admin";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    return Response.json(await listGrants());
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    await changeGrant(actor.id, await readJson(request, grant));
    return new Response(null, { status: 201 });
  });
}

export async function DELETE(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    await changeGrant(actor.id, await readJson(request, revokeGrant));
    return new Response(null, { status: 204 });
  });
}
