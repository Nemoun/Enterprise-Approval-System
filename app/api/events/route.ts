import { currentTokenHash, requireActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { api } from "@/lib/http";
import { subscribe } from "@/lib/services/events";

const encoder = new TextEncoder();

export async function GET(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    const tokenHash = await currentTokenHash();
    const userId = BigInt(actor.id);
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let checking = false;
        const close = (terminate = true) => {
          if (closed) return;
          closed = true;
          unsubscribe();
          clearInterval(heartbeat);
          request.signal.removeEventListener("abort", onAbort);
          if (terminate) controller.close();
        };
        const onAbort = () => close();
        const send = (frame: string) => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(frame)); } catch { close(false); }
        };
        const unsubscribe = subscribe(actor.id, () => send("event: change\ndata: {}\n\n"));
        const heartbeat = setInterval(async () => {
          if (closed || checking) return;
          checking = true;
          try {
            const session = tokenHash && await db.session.findFirst({
              where: { tokenHash, userId, expiresAt: { gt: new Date() }, user: { status: { not: "DISABLED" } } },
              select: { id: true },
            });
            if (!session) close();
            else send(": heartbeat\n\n");
          } catch { close(); }
          finally { checking = false; }
        }, 20000);
        cleanup = () => close(false);
        request.signal.addEventListener("abort", onAbort, { once: true });
        if (request.signal.aborted) close();
        else send("retry: 2500\nevent: ready\ndata: {}\n\n");
      },
      cancel() { cleanup(); },
    });
    return new Response(stream, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    } });
  });
}
