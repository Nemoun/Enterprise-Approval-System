import { logout } from "@/lib/auth";
import { api, checkOrigin } from "@/lib/http";

export async function POST(request: Request) {
  return api(async () => {
    checkOrigin(request);
    await logout();
    return new Response(null, { status: 204 });
  });
}
