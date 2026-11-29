import { api, readJson } from "@/lib/http";
import { registration } from "@/lib/schemas/accounts";
import { register } from "@/lib/services/users";

export async function POST(request: Request) {
  return api(async () => {
    await register(await readJson(request, registration));
    return Response.json({ status: "PENDING" }, { status: 201 });
  });
}
