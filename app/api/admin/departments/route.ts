import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { department, departmentEdit } from "@/lib/schemas/accounts";
import { saveDepartment } from "@/lib/services/admin";
import { departmentOptions } from "@/lib/services/users";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    return Response.json(await departmentOptions());
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    return Response.json(await saveDepartment(actor.id, await readJson(request, department)), { status: 201 });
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    return Response.json(await saveDepartment(actor.id, await readJson(request, departmentEdit)));
  });
}
