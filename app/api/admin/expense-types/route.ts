import { requireActor } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { expenseTypeChange } from "@/lib/schemas/finance";
import { expenseTypeList, saveExpenseType } from "@/lib/services/admin";

export async function GET() {
  return api(async () => {
    await requireActor(true);
    return Response.json(await expenseTypeList());
  });
}

export async function PUT(request: Request) {
  return api(async () => {
    const actor = await requireActor(true);
    await saveExpenseType(actor.id, await readJson(request, expenseTypeChange));
    return new Response(null, { status: 204 });
  });
}
