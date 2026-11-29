import "server-only";
import { Prisma } from "@prisma/client";
import type { ZodType } from "zod";
import { id } from "@/lib/schemas/accounts";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function api(run: () => Promise<Response>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2003", "P2034"].includes(error.code)) {
      return Response.json({ error: { code: "CONFLICT", message: "记录已存在或状态已变化，请刷新后重试。" } }, { status: 409 });
    }
    console.error("API request failed", error instanceof Error ? error.name : "UnknownError");
    return Response.json({ error: { code: "INTERNAL", message: "服务暂时不可用。" } }, { status: 500 });
  }
}

export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  // Next may normalize the request URL host. Use the HTTP Host that the browser addressed.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const expected = process.env.APP_ORIGIN || `${url.protocol}//${host}`;
  if (!origin || origin !== expected) throw new HttpError(403, "INVALID_ORIGIN", "请求来源无效。");
}

export async function readJson<T>(request: Request, schema: ZodType<T>) {
  checkOrigin(request);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new HttpError(415, "CONTENT_TYPE", "请发送 JSON 请求。");
  }
  const result = schema.safeParse(await request.json().catch(() => undefined));
  if (!result.success) {
    const field = result.error.issues[0]?.path[0];
    throw new HttpError(400, "INVALID_INPUT", field ? `请检查字段 ${String(field)} 的格式。` : "提交内容含有无效字段。");
  }
  return result.data;
}

export async function routeId(context: { params: Promise<{ id: string }> }) {
  const parsed = id.safeParse((await context.params).id);
  if (!parsed.success) throw new HttpError(404, "NOT_FOUND", "找不到对应记录。");
  return parsed.data;
}
