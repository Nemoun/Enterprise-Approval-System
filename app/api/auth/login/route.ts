import { logout, setSession } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { login } from "@/lib/schemas/accounts";
import { signIn } from "@/lib/services/users";

export async function POST(request: Request) {
  return api(async () => {
    const session = await signIn(await readJson(request, login));
    await logout();
    await setSession(session.token, session.expires);
    return new Response(null, { status: 204 });
  });
}
