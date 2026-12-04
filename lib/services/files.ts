import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import type { FileUsage } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { Actor } from "@/lib/services/application-access";
import { receiptVisibility, visibility } from "@/lib/services/application-access";
import { collectOrphans, detectMime, diskPath, maxApplicationBytes, maxFiles, maxFileSize, prepareStorage, unlinkStored } from "@/lib/services/file-storage";
import { currentVersion, fieldsIn } from "@/lib/services/templates";
import { conflict, employeeDepartment, missing, withApplication } from "@/lib/services/workflow";

type Target = { applicationId: string; usage: FileUsage; itemId?: string; quoteId?: string; receiptNo?: string; fieldKey?: string };

export async function boundedForm(request: Request) {
  const maxBody = maxFileSize + 64 * 1024;
  if (Number(request.headers.get("content-length")) > maxBody) {
    throw new HttpError(413, "FILE_TOO_LARGE", "单个文件不能超过 10 MB。");
  }
  const reader = request.body?.getReader();
  if (!reader || !request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
    await reader?.cancel();
    throw new HttpError(400, "INVALID_UPLOAD", "请使用附件上传表单。");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBody) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError(413, "FILE_TOO_LARGE", "单个文件不能超过 10 MB。");
    }
    chunks.push(value);
  }
  try {
    return await new Response(Buffer.concat(chunks), { headers: { "Content-Type": request.headers.get("content-type")! } }).formData();
  } catch {
    throw new HttpError(400, "INVALID_UPLOAD", "无法读取附件上传表单。");
  }
}

export async function uploadFile(actorId: string, input: Target, upload: File) {
  if (upload.size > maxFileSize) throw new HttpError(413, "FILE_TOO_LARGE", "单个文件不能超过 10 MB。");
  const data = new Uint8Array(await upload.arrayBuffer());
  const mimeType = detectMime(data);
  if (!mimeType) throw new HttpError(415, "INVALID_FILE_TYPE", "只能上传 JPEG、PNG 或 PDF 文件。");
  if (input.usage === "QUOTE_SCREENSHOT" && !mimeType.startsWith("image/")) {
    throw new HttpError(415, "INVALID_SCREENSHOT", "报价截图仅支持 JPEG 或 PNG。");
  }

  const storedPath = randomBytes(24).toString("hex");
  const sha256 = createHash("sha256").update(data).digest("hex");
  const appId = BigInt(input.applicationId);
  const filename = Array.from(upload.name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, "_")).slice(0, 255).join("") || "附件";
  const receiptNo = input.receiptNo?.trim().toUpperCase() || null;
  let created = false;
  try {
    return await withApplication(actorId, appId, async (tx, actor) => {
      const app = await tx.application.findUnique({ where: { id: appId }, select: { applicantId: true, status: true, type: true, templateVersionId: true } });
      if (!app || app.applicantId !== actor.id) missing();
      if (app.status !== "DRAFT") conflict();
      const department = employeeDepartment(actor);
      if (input.usage === "CUSTOM_FIELD") {
        if (app.type !== "CUSTOM" || !app.templateVersionId) missing();
        const version = await currentVersion(tx, app.templateVersionId, department.id);
        if (!fieldsIn(version.formSchema).some((field) => field.key === input.fieldKey && field.type === "attachment")) missing();
      }

      const expenseItemId = input.itemId ? BigInt(input.itemId) : undefined;
      const supplierQuoteId = input.quoteId ? BigInt(input.quoteId) : undefined;
      if (input.usage === "EXPENSE_ITEM") {
        if (app.type !== "EXPENSE" || !expenseItemId || !await tx.expenseItem.findFirst({
          where: { id: expenseItemId, applicationId: appId, noReceipt: false }, select: { id: true },
        })) missing();
      } else if (input.usage === "QUOTE_ATTACHMENT" || input.usage === "QUOTE_SCREENSHOT") {
        if (app.type !== "PURCHASE" || !supplierQuoteId || !await tx.supplierQuote.findFirst({
          where: { id: supplierQuoteId, applicationId: appId }, select: { id: true },
        })) missing();
      }
      const links = await tx.fileLink.findMany({
        where: { applicationId: appId }, select: { file: { select: { sizeBytes: true, sha256: true, receiptNo: true, kind: true } } },
      });
      if (links.length >= maxFiles || links.reduce((total, { file }) => total + Number(file.sizeBytes), upload.size) > maxApplicationBytes) {
        throw new HttpError(413, "APPLICATION_FILE_LIMIT", "每份申请最多 20 个附件，合计不能超过 100 MB。");
      }
      if (input.usage === "EXPENSE_ITEM" && links.some(({ file }) =>
        file.kind === "RECEIPT" && (file.sha256 === sha256 || (receiptNo && file.receiptNo === receiptNo)))) {
        throw new HttpError(409, "DUPLICATE_RECEIPT", "同一份报销单不能重复使用票据内容或票据号码。");
      }

      await prepareStorage();
      const fileHandle = await open(diskPath(storedPath), "wx");
      created = true;
      try {
        await fileHandle.writeFile(data);
      } finally {
        await fileHandle.close();
      }
      const file = await tx.storedFile.create({
        data: { kind: input.usage === "EXPENSE_ITEM" ? "RECEIPT" : "ATTACHMENT", uploaderId: actor.id,
          filename, storedPath, mimeType, sha256, sizeBytes: BigInt(upload.size), receiptNo,
          links: { create: { applicationId: appId, usageType: input.usage, expenseItemId, supplierQuoteId, fieldKey: input.fieldKey } } },
        select: { id: true },
      });
      return { id: String(file.id) };
    });
  } catch (error) {
    // The transaction may fail after the bytes have been written.
    if (created) await unlinkStored([storedPath]);
    throw error;
  }
}

export async function detachFile(actorId: string, applicationId: string, fileId: string) {
  const appId = BigInt(applicationId);
  const orphanPaths = await withApplication(actorId, appId, async (tx, actor) => {
    const app = await tx.application.findUnique({ where: { id: appId }, select: { applicantId: true, status: true } });
    if (!app || app.applicantId !== actor.id) missing();
    if (app.status !== "DRAFT") conflict();
    const id = BigInt(fileId);
    const deleted = await tx.fileLink.deleteMany({ where: { applicationId: appId, fileId: id } });
    if (!deleted.count) missing();
    return collectOrphans(tx, [id]);
  });
  await unlinkStored(orphanPaths);
}

export async function fileResponse(actor: Actor, id: string, mode: "inline" | "attachment", applicationId?: string) {
  const links = await db.fileLink.findMany({
    where: { fileId: BigInt(id), applicationId: applicationId ? BigInt(applicationId) : undefined, application: visibility(actor) },
    include: { file: true, application: { select: { id: true, type: true } } },
  });
  for (const link of links) {
    const file = link.file;
    if (file.kind === "RECEIPT" && !await db.application.findFirst({
      where: { id: link.applicationId, ...receiptVisibility(actor, link.application) }, select: { id: true },
    })) continue;
    const handle = await open(diskPath(file.storedPath), "r").catch(() => null);
    if (!handle) break;
    try {
      const stat = await handle.stat();
      const magic = Buffer.alloc(8);
      const { bytesRead } = await handle.read(magic, 0, 8, 0);
      if (!stat.isFile() || stat.size > maxFileSize || BigInt(stat.size) !== file.sizeBytes
        || detectMime(magic.subarray(0, bytesRead)) !== file.mimeType) {
        await handle.close();
        break;
      }
      const stream = Readable.toWeb(handle.createReadStream({ start: 0 })) as ReadableStream<Uint8Array>;
      const safeName = encodeURIComponent(file.filename).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase());
      return new Response(stream, { headers: {
        "Content-Type": file.mimeType,
        "Content-Length": String(stat.size),
        "Content-Disposition": `${mode}; filename*=UTF-8''${safeName}`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      } });
    } catch (error) {
      await handle.close();
      throw error;
    }
  }
  throw new HttpError(404, "FILE_MISSING", "附件不存在或不可访问。");
}
