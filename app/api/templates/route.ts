import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { templateBody } from "@/lib/schemas/templates";
import { createTemplate, listAvailableTemplates, listManagedTemplates } from "@/lib/services/templates";

export async function GET(request: Request) {
  return api(async () => {
    const manage = new URL(request.url).searchParams.get("manage") === "1";
    const actor = await requireActor(manage);
    return Response.json({ list: manage ? await listManagedTemplates() : await listAvailableTemplates(actor) });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    return Response.json(await createTemplate(actor.id, await readJson(request, templateBody)), { status: 201 });
  });
}
