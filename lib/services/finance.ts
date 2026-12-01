import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import type { FinanceDraft } from "@/lib/schemas/finance";
import { financeTotal } from "@/lib/schemas/finance";
import { toCents } from "@/lib/schemas/travel";
import { collectOrphans } from "@/lib/services/file-storage";

type Tx = Prisma.TransactionClient;

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_FINANCE", message);
}

function readId(value?: string) {
  return value ? BigInt(value) : null;
}

function verifyRows(rows: { id: bigint }[], incoming: { id?: string }[]) {
  const old = new Set(rows.map(({ id }) => String(id)));
  for (const { id } of incoming) {
    if (id && !old.delete(id)) invalid("明细不属于当前草稿或出现重复，请刷新后重试。");
  }
  return [...old].map(BigInt);
}

async function verifySource(tx: Tx, userId: bigint, sourceId: bigint | null) {
  if (!sourceId) return;
  if (!await tx.application.findFirst({ where: {
    id: sourceId, applicantId: userId, status: "APPROVED", type: { in: ["TRAVEL", "PURCHASE"] },
  }, select: { id: true } })) invalid("只能关联本人已批准的差旅或采购申请。");
}

export async function saveFinanceDetails(tx: Tx, appId: bigint, applicantId: bigint, input: FinanceDraft, create = false) {
  const total = financeTotal(input);
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) invalid("明细合计超出支持的金额范围。");
  const before = create ? [] : await tx.fileLink.findMany({ where: { applicationId: appId }, select: { fileId: true } });
  if (input.type === "PURCHASE") {
    if (input.chosenQuoteIndex !== undefined && !input.quotes[input.chosenQuoteIndex]) invalid("请选择本单内的供应商报价。");
    const deleteIds = verifyRows(create ? [] : await tx.supplierQuote.findMany({
      where: { applicationId: appId }, select: { id: true },
    }), input.quotes);
    if (deleteIds.length) await tx.supplierQuote.deleteMany({ where: { id: { in: deleteIds }, applicationId: appId } });
    const savedQuotes: bigint[] = [];
    for (const item of input.quotes) {
      const data = { supplierName: item.supplierName, quoteDate: new Date(item.quoteDate),
        quoteAmountCents: item.quoteAmount ? toCents(item.quoteAmount) : null, detail: item.detail || null, link: item.link || null };
      const quote = item.id
        ? await tx.supplierQuote.update({ where: { id: BigInt(item.id) }, data, select: { id: true } })
        : await tx.supplierQuote.create({ data: { applicationId: appId, ...data }, select: { id: true } });
      savedQuotes.push(quote.id);
    }
    const data = {
      reason: input.reason, expectedArrivalDate: new Date(input.expectedArrivalDate), budgetCents: toCents(input.budget),
      project: input.project || null, chosenSupplierId: input.chosenQuoteIndex === undefined ? null : savedQuotes[input.chosenQuoteIndex],
      choiceReason: input.choiceReason || null, singleSourceReason: input.singleSourceReason || null, remark: input.remark || null,
    };
    await tx.purchaseRequest.upsert({ where: { applicationId: appId }, create: { applicationId: appId, ...data }, update: data });
    if (!create) await tx.purchaseItem.deleteMany({ where: { applicationId: appId } });
    if (input.items.length) await tx.purchaseItem.createMany({ data: input.items.map((item) => {
      const unitPriceCents = toCents(item.unitPrice);
      return { applicationId: appId, name: item.name, spec: item.spec || null, quantity: item.quantity,
        unit: item.unit, unitPriceCents, amountCents: BigInt(item.quantity) * unitPriceCents };
    }) });
  } else {
    const linkedApplicationId = readId(input.linkedApplicationId);
    await verifySource(tx, applicantId, linkedApplicationId);
    const typeIds = [...new Set(input.items.map(({ typeId }) => BigInt(typeId)))];
    if (typeIds.length && await tx.expenseType.count({ where: { id: { in: typeIds }, isActive: true } }) !== typeIds.length) {
      invalid("请选择已启用的费用类型。");
    }
    const deleteIds = verifyRows(create ? [] : await tx.expenseItem.findMany({
      where: { applicationId: appId }, select: { id: true },
    }), input.items);
    if (deleteIds.length) await tx.expenseItem.deleteMany({ where: { id: { in: deleteIds }, applicationId: appId } });
    for (const item of input.items) {
      const data = { typeId: BigInt(item.typeId), occurredDate: new Date(item.occurredDate),
        purpose: item.purpose, amountCents: toCents(item.amount), noReceipt: item.noReceipt,
        noReceiptReason: item.noReceipt ? item.noReceiptReason || null : null };
      if (item.id) {
        const id = BigInt(item.id);
        if (item.noReceipt && await tx.fileLink.count({ where: { expenseItemId: id } })) {
          invalid("已有票据的明细需先移除票据，才能改为无票。");
        }
        await tx.expenseItem.update({ where: { id }, data });
      } else await tx.expenseItem.create({ data: { applicationId: appId, ...data } });
    }
    const data = { description: input.description, linkedApplicationId, remark: input.remark || null };
    await tx.expenseRequest.upsert({ where: { applicationId: appId }, create: { applicationId: appId, ...data }, update: data });
  }
  return { total, orphanPaths: await collectOrphans(tx, before.map(({ fileId }) => fileId)) };
}

export async function financeSubmissionTotal(tx: Tx, app: { id: bigint; type: string; applicantId: bigint }) {
  const applicationId = app.id;
  if (app.type === "PURCHASE") {
    const [request, items, quotes] = await Promise.all([
      tx.purchaseRequest.findUnique({ where: { applicationId } }),
      tx.purchaseItem.findMany({ where: { applicationId } }),
      tx.supplierQuote.findMany({ where: { applicationId }, include: { fileLinks: { select: { usageType: true } } } }),
    ]);
    if (!request || items.length < 2) invalid("采购申请至少需要两条采购明细。");
    const namedSuppliers = new Set(quotes.map((quote) => quote.supplierName.trim().normalize("NFKC").toLowerCase()));
    if (quotes.length < 1 || namedSuppliers.size !== quotes.length || (quotes.length < 2 && !request.singleSourceReason)) {
      invalid("请填写两家不同供应商的报价，或为单一来源采购填写一条报价和原因。");
    }
    const chosen = quotes.find((quote) => quote.id === request.chosenSupplierId);
    if (!chosen) invalid("请选择拟选供应商。");
    for (const quote of quotes) {
      if (quote.quoteAmountCents === null && !quote.detail) invalid("每家供应商须填写报价金额或报价明细。");
      if (!quote.detail && !quote.fileLinks.length) invalid("每家供应商须附报价附件或填写文字依据。");
      if (quote.link && !quote.fileLinks.some(({ usageType }) => usageType === "QUOTE_SCREENSHOT")) {
        invalid("提供线上购买链接的报价须上传截图。");
      }
    }
    const chosenAmount = chosen.quoteAmountCents;
    const requiresReason = quotes.length > 1 && (chosenAmount === null
      || quotes.some((quote) => quote.quoteAmountCents === null || quote.quoteAmountCents < chosenAmount));
    if (requiresReason && !request.choiceReason) invalid("未选最低价或报价金额无法直接比较时，须填写选择理由。");
    const total = items.reduce((sum, item) => sum + BigInt(item.quantity) * item.unitPriceCents, 0n);
    if (total > request.budgetCents) invalid("采购明细合计不能超过预算上限。");
    return total;
  }

  const [request, items] = await Promise.all([
    tx.expenseRequest.findUnique({ where: { applicationId } }),
    tx.expenseItem.findMany({
      where: { applicationId }, include: { type: { select: { isActive: true } }, _count: { select: { fileLinks: true } } },
    }),
  ]);
  if (!request || items.length < 3) invalid("报销申请至少需要三条费用明细。");
  await verifySource(tx, app.applicantId, request.linkedApplicationId);
  for (const item of items) {
    if (!item.type.isActive || item.amountCents <= 0n) invalid("费用类型必须启用，金额须大于零。");
    if (item.noReceipt ? !item.noReceiptReason || item._count.fileLinks > 0 : item._count.fileLinks === 0) {
      invalid("每条明细须上传票据，或勾选无票并填写原因。");
    }
  }
  return items.reduce((sum, item) => sum + item.amountCents, 0n);
}

export async function financeOptions(userId: string) {
  const [types, sources] = await Promise.all([
    db.expenseType.findMany({ where: { isActive: true }, orderBy: { id: "asc" }, select: { id: true, name: true } }),
    db.application.findMany({
      where: { applicantId: BigInt(userId), status: "APPROVED", type: { in: ["TRAVEL", "PURCHASE"] } },
      orderBy: { id: "desc" }, select: { id: true, title: true, applicationNo: true },
    }),
  ]);
  return { types: types.map((item) => ({ ...item, id: String(item.id) })), sources: sources.map((item) => ({ ...item, id: String(item.id) })) };
}

export async function cloneDetails(tx: Tx, source: bigint, target: bigint, type: string) {
  const quotes = new Map<bigint, bigint>();
  const items = new Map<bigint, bigint>();
  if (type === "TRAVEL") {
    const { applicationId: _id, ...data } = await tx.travelRequest.findUniqueOrThrow({ where: { applicationId: source } });
    await tx.travelRequest.create({ data: { applicationId: target, ...data } });
  } else if (type === "PURCHASE") {
    const { applicationId: _id, chosenSupplierId, ...data } = await tx.purchaseRequest.findUniqueOrThrow({ where: { applicationId: source } });
    const purchaseItems = await tx.purchaseItem.findMany({ where: { applicationId: source }, orderBy: { id: "asc" } });
    await tx.purchaseItem.createMany({ data: purchaseItems.map(({ id: _id, applicationId: _source, ...item }) => ({ ...item, applicationId: target })) });
    for (const { id, applicationId: _source, ...item } of await tx.supplierQuote.findMany({ where: { applicationId: source }, orderBy: { id: "asc" } })) {
      const row = await tx.supplierQuote.create({ data: { ...item, applicationId: target }, select: { id: true } });
      quotes.set(id, row.id);
    }
    await tx.purchaseRequest.create({ data: { ...data, chosenSupplierId: chosenSupplierId ? quotes.get(chosenSupplierId) : null, applicationId: target } });
  } else {
    const { applicationId: _id, ...data } = await tx.expenseRequest.findUniqueOrThrow({ where: { applicationId: source } });
    await tx.expenseRequest.create({ data: { ...data, applicationId: target } });
    for (const { id, applicationId: _source, ...item } of await tx.expenseItem.findMany({ where: { applicationId: source }, orderBy: { id: "asc" } })) {
      const row = await tx.expenseItem.create({ data: { ...item, applicationId: target }, select: { id: true } });
      items.set(id, row.id);
    }
  }

  const links = await tx.fileLink.findMany({ where: { applicationId: source } });
  if (links.length) await tx.fileLink.createMany({ data: links.map(({ fileId, usageType, supplierQuoteId, expenseItemId }) => ({
    applicationId: target, fileId, usageType,
    supplierQuoteId: supplierQuoteId ? quotes.get(supplierQuoteId) : null,
    expenseItemId: expenseItemId ? items.get(expenseItemId) : null,
  })) });
}
