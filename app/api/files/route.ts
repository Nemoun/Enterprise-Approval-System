import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { api, checkOrigin, HttpError } from "@/lib/http";
import { id } from "@/lib/schemas/accounts";
import { fileUsage } from "@/lib/schemas/finance";
import { fieldKey } from "@/lib/schemas/templates";
import { boundedForm, uploadFile } from "@/lib/services/files";

const target = z.strictObject({
  applicationId: id, usage: fileUsage, itemId: id.optional(), quoteId: id.optional(),
  receiptNo: z.string().trim().max(50).optional(), fieldKey: fieldKey.optional(),
}).refine(({ usage, itemId, quoteId, receiptNo, fieldKey }) => {
  if (usage === "CUSTOM_FIELD") return Boolean(fieldKey && !itemId && !quoteId && !receiptNo);
  if (fieldKey) return false;
  if (usage === "EXPENSE_ITEM") return itemId && !quoteId;
  if (usage === "QUOTE_ATTACHMENT" || usage === "QUOTE_SCREENSHOT") return quoteId && !itemId && !receiptNo;
  return !itemId && !quoteId && !receiptNo;
});

export async function POST(request: Request) {
  return api(async () => {
    const actor = await requireActor();
    checkOrigin(request);
    if (actor.status !== "ACTIVE") throw new HttpError(403, "READ_ONLY", "仅启用账号可上传附件。");
    const form = await boundedForm(request);
    const { file, ...input } = Object.fromEntries(form);
    const parsed = target.safeParse(input);
    if (!parsed.success || !(file instanceof File) || form.getAll("file").length !== 1) {
      throw new HttpError(400, "INVALID_UPLOAD", "请指定附件用途并选择一个文件。");
    }
    return Response.json(await uploadFile(actor.id, parsed.data, file), { status: 201 });
  });
}
