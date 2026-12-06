import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { currentTokenHash } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ApplicationType, Draft } from "@/lib/schemas/finance";
import { applicationType, dateValue } from "@/lib/schemas/finance";
import { travelDetails } from "@/lib/schemas/travel";
import { shanghaiDateRange } from "@/lib/schemas/query";
import type { ApplicationQuery } from "@/lib/schemas/query";
import type { Actor } from "@/lib/services/application-access";
import { receiptVisibility, visibility } from "@/lib/services/application-access";
import { collectOrphans, unlinkStored } from "@/lib/services/file-storage";
import { cloneDetails, saveFinanceDetails } from "@/lib/services/finance";
import { availableTemplate, customReapplication, fieldsIn, formInputs, validateCustomDraft } from "@/lib/services/templates";
import { activeUser, conflict, employeeDepartment, missing, withApplication } from "@/lib/services/workflow";

const prefixes: Record<ApplicationType, string> = { TRAVEL: "TR", PURCHASE: "PU", EXPENSE: "EX", CUSTOM: "CU" };

function applicationNo(type: ApplicationType) {
  return prefixes[type] + "-" + randomBytes(12).toString("hex").toUpperCase();
}

export async function createApplication(actorId: string, input: Draft) {
  const hash = await currentTokenHash();
  const type = "type" in input ? input.type : "TRAVEL";
  return db.$transaction(async (tx) => {
    const actor = await activeUser(tx, actorId, hash);
    const department = employeeDepartment(actor);
    const travel = "type" in input ? undefined : travelDetails(input);
    const custom = "type" in input && input.type === "CUSTOM" ? await validateCustomDraft(tx, input, department.id) : undefined;
    const created = await tx.application.create({ data: {
      applicationNo: applicationNo(type), type, applicantId: actor.id, departmentId: department.id,
      title: input.title, totalAmountCents: travel?.budgetCents ?? 0n, travel: travel ? { create: travel } : undefined,
      ...custom,
    }, select: { id: true } });
    if ("type" in input && input.type !== "CUSTOM") {
      const { total } = await saveFinanceDetails(tx, created.id, actor.id, input, true);
      await tx.application.update({ where: { id: created.id }, data: { totalAmountCents: total } });
    }
    return { id: String(created.id) };
  }, { isolationLevel: "ReadCommitted" });
}

export async function editApplication(actorId: string, id: string, input?: Draft) {
  const appId = BigInt(id);
  const orphanPaths = await withApplication(actorId, appId, async (tx, actor) => {
    const app = await tx.application.findUnique({ where: { id: appId } });
    if (!app || app.applicantId !== actor.id || !applicationType.safeParse(app.type).success) missing();
    if (app.status !== "DRAFT") conflict();
    if (!input) {
      const links = await tx.fileLink.findMany({ where: { applicationId: appId }, select: { fileId: true } });
      await tx.application.delete({ where: { id: appId } });
      return collectOrphans(tx, links.map(({ fileId }) => fileId));
    }
    if (app.type !== ("type" in input ? input.type : "TRAVEL")) conflict();
    const department = employeeDepartment(actor);
    if ("type" in input && input.type === "CUSTOM") {
      if (app.templateVersionId !== BigInt(input.templateVersionId)) conflict();
      const custom = await validateCustomDraft(tx, input, department.id);
      await tx.application.update({ where: { id: appId }, data: {
        title: input.title, formData: custom.formData, revision: { increment: 1 },
      } });
      return [];
    }
    if ("type" in input) {
      const result = await saveFinanceDetails(tx, appId, actor.id, input);
      await tx.application.update({ where: { id: appId }, data: {
        title: input.title, totalAmountCents: result.total, revision: { increment: 1 },
      } });
      return result.orphanPaths;
    }
    const travel = travelDetails(input);
    await tx.application.update({ where: { id: appId }, data: {
      title: input.title, totalAmountCents: travel.budgetCents, travel: { update: travel }, revision: { increment: 1 },
    } });
    return [];
  });
  await unlinkStored(orphanPaths);
}

export async function reapply(actorId: string, id: string) {
  const appId = BigInt(id);
  return withApplication(actorId, appId, async (tx, actor) => {
    const app = await tx.application.findUnique({
      where: { id: appId }, include: { replacement: { select: { id: true } } },
    });
    if (!app || app.applicantId !== actor.id) missing();
    const type = applicationType.safeParse(app.type);
    if (!type.success) missing();
    if (app.status !== "REJECTED" && app.status !== "WITHDRAWN") conflict();
    const department = employeeDepartment(actor);
    if (app.replacement) return { id: String(app.replacement.id) };
    if (type.data === "CUSTOM" && !app.templateVersionId) missing();
    const custom = app.templateVersionId ? await customReapplication(tx, app.templateVersionId, department.id, app.formData) : null;
    const created = await tx.application.create({ data: {
      applicationNo: applicationNo(type.data), type: type.data, applicantId: actor.id, departmentId: department.id,
      title: app.title, totalAmountCents: app.totalAmountCents,
      parentId: app.id, versionNo: app.versionNo + 1, templateVersionId: custom?.templateVersionId, formData: custom?.formData,
    }, select: { id: true } });
    if (custom) {
      const links = await tx.fileLink.findMany({ where: { applicationId: app.id, OR: [
        { usageType: "GENERAL_ATTACHMENT" }, { usageType: "CUSTOM_FIELD", fieldKey: { in: custom.attachmentKeys } },
      ] }, select: { fileId: true, usageType: true, fieldKey: true } });
      if (links.length) await tx.fileLink.createMany({ data: links.map((link) => ({ ...link, applicationId: created.id })) });
    } else await cloneDetails(tx, app.id, created.id, type.data);
    return { id: String(created.id) };
  });
}

export const pageSize = 20;

export function pageNumber(value?: string | null) {
  const page = Number(value ?? 1);
  return Number.isSafeInteger(page) && page >= 1 && page <= 1000000 ? page : 1;
}

const summaryFields = {
  id: true, type: true, title: true, applicationNo: true, status: true, versionNo: true, totalAmountCents: true,
} satisfies Prisma.ApplicationSelect;

function serializeSummary(row: Prisma.ApplicationGetPayload<{ select: typeof summaryFields }>) {
  return {
    id: String(row.id), type: row.type, title: row.title, applicationNo: row.applicationNo, status: row.status,
    versionNo: row.versionNo, totalAmountCents: Number(row.totalAmountCents),
  };
}

export async function listApplications(actor: Actor, filters: ApplicationQuery) {
  const { page, pageSize, sort, view, type, status, keyword, from, to } = filters;
  const where: Prisma.ApplicationWhereInput = {
    type: type || { in: applicationType.options }, status: status || undefined,
    createdAt: shanghaiDateRange(from, to),
    AND: [
      view === "mine" ? { applicantId: BigInt(actor.id) } : visibility(actor),
      ...(keyword ? [{ OR: [{ title: { contains: keyword } }, { applicationNo: { contains: keyword } }] }] : []),
    ],
  };
  const [rows, total] = await db.$transaction([
    db.application.findMany({ where, select: summaryFields, take: pageSize, skip: (page - 1) * pageSize, orderBy: { id: sort === "oldest" ? "asc" : "desc" } }),
    db.application.count({ where }),
  ]);
  return { list: rows.map(serializeSummary), total, page, pageSize };
}

export async function listAssignments(actor: Actor, page: number, done: boolean) {
  const status = done ? { in: ["APPROVED", "REJECTED"] as const } : "PENDING" as const;
  if (actor.status !== "ACTIVE") return { list: [], total: 0 };
  const where: Prisma.ProcessAssignmentWhereInput = {
    assigneeId: BigInt(actor.id), status: typeof status === "string" ? status : { in: [...status.in] },
  };
  const [rows, total] = await db.$transaction([
    db.processAssignment.findMany({
      where, take: pageSize, skip: (page - 1) * pageSize, orderBy: { id: "desc" },
      select: { id: true, status: true, node: { select: { name: true, process: { select: { application: { select: summaryFields } } } } } },
    }),
    db.processAssignment.count({ where }),
  ]);
  return { list: rows.map((row) => ({ id: String(row.id), status: row.status, node: row.node.name, application: serializeSummary(row.node.process.application) })), total };
}

export async function applicationDetail(actor: Actor, id: string) {
  const app = await db.application.findFirst({
    where: { id: BigInt(id), type: { in: applicationType.options }, ...visibility(actor) },
    include: {
      templateVersion: { select: { id: true, templateId: true, versionNo: true, name: true, description: true, formSchema: true } },
      travel: true, purchase: true, purchaseItems: { orderBy: { id: "asc" } }, supplierQuotes: { orderBy: { id: "asc" } },
      expense: { include: { linkedApplication: { select: { id: true, applicationNo: true, title: true, type: true } } } },
      expenseItems: { orderBy: { id: "asc" }, include: { type: { select: { name: true, isActive: true } } } },
      fileLinks: { orderBy: { id: "asc" }, include: { file: { select: { id: true, filename: true, kind: true, sizeBytes: true, mimeType: true, receiptNo: true } } } },
      applicant: { select: { name: true } }, department: { select: { name: true } },
      process: { select: { nodes: { orderBy: { seq: "asc" }, select: {
        name: true, seq: true, status: true, assignments: { orderBy: { id: "asc" }, select: {
          id: true, assigneeId: true, assigneeName: true, status: true,
        } },
      } } } },
      records: { orderBy: { id: "asc" } },
    },
  });
  if (!app) return null;
  const canReadReceipts = !app.fileLinks.some(({ file }) => file.kind === "RECEIPT") || await db.application.findFirst({
    where: { id: app.id, ...receiptVisibility(actor, app) }, select: { id: true },
  });
  const files = app.fileLinks.filter(({ file }) => file.kind !== "RECEIPT" || canReadReceipts).map((link) => ({
    id: String(link.file.id), filename: link.file.filename, mimeType: link.file.mimeType, sizeBytes: Number(link.file.sizeBytes),
    receiptNo: link.file.receiptNo, usageType: link.usageType, fieldKey: link.fieldKey,
    quoteId: link.supplierQuoteId === null ? null : String(link.supplierQuoteId),
    itemId: link.expenseItemId === null ? null : String(link.expenseItemId),
  }));
  const travel = app.travel;
  const purchase = app.purchase;
  const expense = app.expense;
  const snapshot = app.snapshot as { applicantName: string; departmentName: string; thresholdCents: string } | null;
  const owner = String(app.applicantId) === actor.id;
  const version = app.templateVersion;
  const fields = version ? fieldsIn(version.formSchema) : [];
  const currentTemplate = owner && version && app.status === "DRAFT" ? await availableTemplate(actor, String(version.templateId)) : null;
  const nodes = app.process?.nodes ?? [];
  const current = nodes.find(({ seq }) => seq === app.currentNodeSeq);
  const assignment = !owner && actor.status === "ACTIVE" && app.status === "PENDING"
    ? current?.assignments.find((item) => String(item.assigneeId) === actor.id && item.status === "PENDING") : undefined;
  return {
    ...serializeSummary(app), revision: app.revision, owner, snapshot: app.snapshot,
    applicantName: snapshot?.applicantName ?? app.applicant.name, departmentName: snapshot?.departmentName ?? app.department.name,
    parentId: app.parentId === null ? null : String(app.parentId), submittedAt: app.submittedAt,
    currentNodeSeq: app.currentNodeSeq, assignmentId: assignment ? String(assignment.id) : null,
    files, receiptsRestricted: !canReadReceipts,
    custom: version ? {
      templateId: String(version.templateId), versionId: String(version.id), versionNo: version.versionNo,
      name: version.name, description: version.description, fields,
      values: formInputs(fields, app.formData), editable: currentTemplate?.versionId === String(version.id),
    } : null,
    travel: travel ? {
      origin: travel.origin, destination: travel.destination, startTime: travel.startTime, endTime: travel.endTime,
      purpose: travel.purpose, companions: travel.companions, transport: travel.transport, budgetCents: Number(travel.budgetCents),
      durationDays: travel.durationDays, durationBasis: travel.durationBasis,
    } : null,
    purchase: purchase ? {
      reason: purchase.reason, expectedArrivalDate: dateValue(purchase.expectedArrivalDate), budgetCents: Number(purchase.budgetCents),
      project: purchase.project, choiceReason: purchase.choiceReason, singleSourceReason: purchase.singleSourceReason, remark: purchase.remark,
      chosenSupplierId: purchase.chosenSupplierId === null ? null : String(purchase.chosenSupplierId),
      items: app.purchaseItems.map((item) => ({ name: item.name, spec: item.spec, quantity: item.quantity, unit: item.unit,
        unitPriceCents: Number(item.unitPriceCents), amountCents: Number(item.amountCents) })),
      quotes: app.supplierQuotes.map((quote) => ({ id: String(quote.id), supplierName: quote.supplierName,
        quoteDate: dateValue(quote.quoteDate), quoteAmountCents: quote.quoteAmountCents === null ? null : Number(quote.quoteAmountCents),
        detail: quote.detail, link: quote.link })),
    } : null,
    expense: expense ? {
      description: expense.description, remark: expense.remark,
      linkedApplication: expense.linkedApplication && { ...expense.linkedApplication, id: String(expense.linkedApplication.id) },
      items: app.expenseItems.map((item) => ({ id: String(item.id), typeId: String(item.typeId), typeName: item.type.name,
        isTypeActive: item.type.isActive, occurredDate: dateValue(item.occurredDate), purpose: item.purpose, amountCents: Number(item.amountCents),
        noReceipt: item.noReceipt, noReceiptReason: item.noReceiptReason })),
    } : null,
    nodes: nodes.map(({ assignments, ...node }) => ({ ...node, assignments: assignments.map(({ assigneeName, status }) => ({ assigneeName, status })) })),
    records: app.records.map(({ id, nodeSeq, actorName, action, comment, result, createdAt }) =>
      ({ id: String(id), nodeSeq, actorName, action, comment, result, createdAt })),
  };
}
