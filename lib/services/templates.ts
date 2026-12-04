import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { id } from "@/lib/schemas/accounts";
import { formatCents, toCents } from "@/lib/schemas/travel";
import {
  approverRule, dynamicValues, templateBody, templateFields,
} from "@/lib/schemas/templates";
import type { CustomDraft, Field, TemplateBody } from "@/lib/schemas/templates";
import { z } from "zod";
import type { Actor } from "@/lib/services/application-access";
import { asAdmin, audit } from "@/lib/services/admin";
import { departmentOptions } from "@/lib/services/users";
import { hasRole } from "@/lib/rbac";

type Tx = Prisma.TransactionClient;
const fullVersion = { nodes: { orderBy: { seq: "asc" as const } } } satisfies Prisma.TemplateVersionInclude;
type Version = Prisma.TemplateVersionGetPayload<{ include: typeof fullVersion }>;
const departmentIds = z.array(id);

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_TEMPLATE", message);
}

function missing(): never {
  throw new HttpError(404, "TEMPLATE_NOT_FOUND", "未找到可用的流程模板。");
}

function unavailable(): never {
  throw new HttpError(409, "TEMPLATE_CHANGED", "模板已更新、停用或不再适用于你的部门，请重新选择当前模板。");
}

function statusChanged(): never {
  throw new HttpError(409, "TEMPLATE_DRAFT_CHANGED", "模板草稿已变化，请刷新后重试。");
}

function dateLabel(value: Date | null) {
  return value ? value.toISOString() : null;
}

export function fieldsIn(schema: Prisma.JsonValue): Field[] {
  return templateFields.parse(z.object({ fields: z.unknown() }).parse(schema).fields);
}

function versionView(version: Version) {
  return {
    id: String(version.id), versionNo: version.versionNo, revision: version.revision,
    name: version.name, description: version.description, status: version.status, publishedAt: dateLabel(version.publishedAt),
    departments: departmentIds.parse(version.applicableDepartments),
    fields: fieldsIn(version.formSchema),
    nodes: version.nodes.map((node) => ({ name: node.name, rule: approverRule.parse(node.assigneeRule), seq: node.seq })),
  };
}

function matchesDepartment(version: { applicableDepartments: Prisma.JsonValue }, departmentId: string) {
  const departments = departmentIds.parse(version.applicableDepartments);
  return !departments.length || departments.includes(departmentId);
}

export async function listAvailableTemplates(actor: Actor) {
  if (!actor.department || !hasRole(actor, "EMPLOYEE")) return [];
  const entries = await db.processTemplate.findMany({
    where: { status: "ENABLED", currentVersion: { status: "PUBLISHED" } },
    orderBy: { id: "asc" }, include: { currentVersion: true },
  });
  const department = actor.department.id;
  return entries.flatMap(({ id, currentVersion: version }) =>
    version && matchesDepartment(version, department) ? [{
      id: String(id), versionId: String(version.id), versionNo: version.versionNo, name: version.name, description: version.description,
    }] : []);
}

export async function availableTemplate(actor: Actor, templateId: string) {
  if (!actor.department || !hasRole(actor, "EMPLOYEE")) return null;
  const template = await db.processTemplate.findFirst({
    where: { id: BigInt(templateId), status: "ENABLED", currentVersion: { status: "PUBLISHED" } }, include: { currentVersion: true },
  });
  const version = template?.currentVersion;
  if (!version || !matchesDepartment(version, actor.department.id)) return null;
  return { templateId, versionId: String(version.id), versionNo: version.versionNo,
    name: version.name, description: version.description, fields: fieldsIn(version.formSchema) };
}

export async function listManagedTemplates() {
  const templates = await db.processTemplate.findMany({
    orderBy: { id: "desc" }, include: {
      currentVersion: { select: { name: true, versionNo: true } },
      versions: { where: { status: "DRAFT" }, take: 1, select: { name: true } },
    },
  });
  return templates.map(({ id, status, currentVersion, versions }) => ({
    id: String(id), status, name: currentVersion?.name ?? versions[0]?.name ?? "未命名模板",
    publishedVersionNo: currentVersion?.versionNo ?? null, hasDraft: versions.length > 0,
  }));
}

export async function managedTemplate(templateId: string) {
  const template = await db.processTemplate.findUnique({
    where: { id: BigInt(templateId) },
    include: { versions: { orderBy: { versionNo: "desc" }, include: fullVersion } },
  });
  if (!template) return null;
  const base = template.versions.find(({ status }) => status === "DRAFT")
    ?? template.versions.find(({ id }) => id === template.currentVersionId);
  return {
    id: String(template.id), status: template.status,
    currentVersionId: template.currentVersionId === null ? null : String(template.currentVersionId),
    base: base ? versionView(base) : null,
    versions: template.versions.map(({ id, name, versionNo, status, publishedAt }) =>
      ({ id: String(id), name, versionNo, status, publishedAt: dateLabel(publishedAt) })),
  };
}

function versionData(body: TemplateBody) {
  return { name: body.name, description: body.description, applicableDepartments: body.departments, formSchema: { fields: body.fields } };
}

function nodeData(body: TemplateBody) {
  return body.nodes.map((node, index) => ({ seq: index + 1, name: node.name, assigneeRule: node.rule }));
}

export function createTemplate(actorId: string, body: TemplateBody) {
  return asAdmin(actorId, async (tx, actor) => {
    const template = await tx.processTemplate.create({
      data: { createdBy: actor, versions: { create: { ...versionData(body), versionNo: 1, nodes: { create: nodeData(body) } } } },
    });
    await audit(tx, actor, "TEMPLATE", template.id, "CREATE", { name: body.name });
    return { id: String(template.id) };
  });
}

async function lockTemplate(tx: Tx, templateId: bigint) {
  await tx.$queryRaw`SELECT id FROM process_templates WHERE id = ${templateId} FOR UPDATE`;
  const row = await tx.processTemplate.findUnique({ where: { id: templateId } });
  if (!row) missing();
  return row;
}

export function saveTemplate(actorId: string, templateId: string, body: TemplateBody & { baseId: string; revision: number }) {
  return asAdmin(actorId, async (tx, actor) => {
    const template = await lockTemplate(tx, BigInt(templateId));
    const draft = await tx.templateVersion.findFirst({ where: { templateId: template.id, status: "DRAFT" } });
    const base = draft ?? (template.currentVersionId
      ? await tx.templateVersion.findUnique({ where: { id: template.currentVersionId } })
      : null);
    if (!base || base.id !== BigInt(body.baseId) || base.revision !== body.revision) statusChanged();
    const updated = draft
      ? await tx.templateVersion.update({ where: { id: draft.id }, data: {
        ...versionData(body), revision: { increment: 1 }, nodes: { deleteMany: {}, create: nodeData(body) },
      } })
      : await tx.templateVersion.create({ data: {
        ...versionData(body), templateId: template.id,
        versionNo: (await tx.templateVersion.count({ where: { templateId: template.id } })) + 1,
        nodes: { create: nodeData(body) },
      } });
    await audit(tx, actor, "TEMPLATE", template.id, "SAVE_DRAFT", { versionNo: updated.versionNo, revision: updated.revision });
  }, undefined, "ReadCommitted");
}

export function publishTemplate(actorId: string, templateId: string, versionId: string, revision: number) {
  return asAdmin(actorId, async (tx, actor) => {
    const template = await lockTemplate(tx, BigInt(templateId));
    const draft = await tx.templateVersion.findFirst({
      where: { id: BigInt(versionId), templateId: template.id, status: "DRAFT" }, include: fullVersion,
    });
    if (!draft || draft.revision !== revision) statusChanged();
    const view = versionView(draft);
    if (!templateBody.safeParse({
      name: view.name, description: view.description, departments: view.departments, fields: view.fields,
      nodes: view.nodes.map(({ name, rule }) => ({ name, rule })),
    }).success) invalid("模板包含无效的字段或节点配置。");
    if (view.fields.length < 1 || view.nodes.length < 2 || view.nodes.some(({ seq }, index) => seq !== index + 1)) {
      invalid("发布前请至少配置一个表单字段和两个顺序审批节点。");
    }
    const departments = view.departments.map(BigInt);
    if (departments.length && await tx.department.count({ where: { id: { in: departments } } }) !== departments.length) {
      invalid("适用部门包含不存在的部门。");
    }
    const users = [...new Set(view.nodes.flatMap(({ rule }) => rule.type === "USER" ? [BigInt(rule.userId)] : []))];
    if (users.length && await tx.user.count({ where: { id: { in: users }, status: "ACTIVE" } }) !== users.length) {
      invalid("指定审批人必须是已启用的用户。");
    }
    if (template.currentVersionId) {
      await tx.templateVersion.update({ where: { id: template.currentVersionId }, data: { status: "ARCHIVED" } });
    }
    await tx.templateVersion.update({ where: { id: draft.id }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedBy: actor } });
    await tx.processTemplate.update({ where: { id: template.id }, data: { currentVersionId: draft.id } });
    await audit(tx, actor, "TEMPLATE", template.id, "PUBLISH", { versionNo: draft.versionNo });
  }, undefined, "ReadCommitted");
}

export function enableTemplate(actorId: string, templateId: string, enabled: boolean) {
  return asAdmin(actorId, async (tx, actor) => {
    const template = await lockTemplate(tx, BigInt(templateId));
    const status = enabled ? "ENABLED" : "DISABLED";
    if (status === template.status) return;
    if (enabled && !template.currentVersionId) invalid("请先发布模板版本，再启用。");
    await tx.processTemplate.update({ where: { id: template.id }, data: { status } });
    await audit(tx, actor, "TEMPLATE", template.id, status, { status });
  }, undefined, "ReadCommitted");
}

export async function currentVersion(tx: Tx, versionId: bigint, departmentId: bigint, requireExact = true) {
  const source = await tx.templateVersion.findUnique({ where: { id: versionId }, select: { templateId: true } });
  if (!source) missing();
  const template = await lockTemplate(tx, source.templateId);
  if (template.status !== "ENABLED" || !template.currentVersionId
    || (requireExact && template.currentVersionId !== versionId)) unavailable();
  const version = await tx.templateVersion.findUniqueOrThrow({ where: { id: template.currentVersionId }, include: fullVersion });
  if (version.templateId !== template.id || version.status !== "PUBLISHED" || !matchesDepartment(version, String(departmentId))) unavailable();
  return version;
}

export function validateValues(version: Version, values: unknown, complete = false) {
  const fields = fieldsIn(version.formSchema);
  const checked = dynamicValues(fields, complete).safeParse(values);
  if (!checked.success) {
    const key = checked.error.issues[0]?.path[0];
    const label = fields.find((field) => field.key === key)?.label;
    invalid(label ? `请检查字段「${label}」的必填项或格式。` : "表单包含模板未定义的字段。");
  }
  return Object.fromEntries(Object.entries(checked.data).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

function storedValues(fields: Field[], values: Record<string, string>): Prisma.InputJsonObject {
  const data: Record<string, string | number> = { ...values };
  for (const field of fields) {
    if (field.type === "amount" && values[field.key]) data[field.key] = Number(toCents(values[field.key]));
  }
  return data;
}

export function formInputs(fields: Field[], values: Prisma.JsonValue) {
  const data = z.record(z.string(), z.union([z.string(), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)])).parse(values);
  const types = new Map(fields.map(({ key, type }) => [key, type]));
  return Object.fromEntries(Object.entries(data).map(([key, value]) => {
    if (typeof value === "string") return [key, value];
    if (types.get(key) !== "amount") throw new Error("Invalid stored form value.");
    return [key, formatCents(BigInt(value))];
  }));
}

export async function validateCustomDraft(tx: Tx, input: CustomDraft, departmentId: bigint) {
  const version = await currentVersion(tx, BigInt(input.templateVersionId), departmentId);
  return { templateVersionId: version.id, formData: storedValues(fieldsIn(version.formSchema), validateValues(version, input.values)) };
}

export async function customSubmission(tx: Tx, app: {
  id: bigint; applicantId: bigint; templateVersionId: bigint | null; formData: Prisma.JsonValue;
}, departmentId: bigint) {
  if (!app.templateVersionId) missing();
  const version = await currentVersion(tx, app.templateVersionId, departmentId);
  const fields = fieldsIn(version.formSchema);
  validateValues(version, formInputs(fields, app.formData), true);
  const attachments = await tx.fileLink.findMany({ where: { applicationId: app.id, usageType: "CUSTOM_FIELD" }, select: { fieldKey: true } });
  for (const field of fields) {
    if (field.type === "attachment" && field.required && !attachments.some(({ fieldKey }) => fieldKey === field.key)) {
      invalid(`请为「${field.label}」上传附件。`);
    }
  }

  const nodes = version.nodes.map(({ seq, name, assigneeRule }) => ({ seq, name, rule: approverRule.parse(assigneeRule) }));
  const users = nodes.flatMap(({ rule }) => rule.type === "USER" ? [BigInt(rule.userId)] : []);
  const userSelect = { id: true, name: true, department: { select: { name: true } } } satisfies Prisma.UserSelect;
  const [specific, scopedRoles] = await Promise.all([
    tx.user.findMany({ where: { id: { in: users, not: app.applicantId }, status: "ACTIVE" }, select: userSelect }),
    tx.userRole.findMany({
      where: { revokedAt: null, userId: { not: app.applicantId }, user: { status: "ACTIVE" },
        OR: [{ departmentId, role: { code: "DEPT_MANAGER" } }, { departmentId: null, role: { code: "HEAD" } }],
      }, select: { role: { select: { code: true } }, user: { select: userSelect } }, orderBy: { userId: "asc" },
    }),
  ]);
  const departmentManager = scopedRoles.find(({ role }) => role.code === "DEPT_MANAGER")?.user;
  const head = scopedRoles.find(({ role }) => role.code === "HEAD")?.user;
  const steps = nodes.map(({ rule, ...node }) => {
    const selected = rule.type === "USER" ? specific.find(({ id }) => String(id) === rule.userId) : departmentManager;
    const assignee = selected ?? head;
    if (!assignee) throw new HttpError(409, "NO_APPROVER", `${node.name}缺少可用审批人，请联系管理员。`);
    return { ...node, rule, code: rule.type, mergeRule: "SINGLE" as const, fallback: !selected, assignees: [assignee] };
  });
  return { steps, template: { id: String(version.templateId), versionId: String(version.id), versionNo: version.versionNo, name: version.name } };
}

export async function customReapplication(tx: Tx, oldId: bigint, departmentId: bigint, values: Prisma.JsonValue) {
  const version = await currentVersion(tx, oldId, departmentId, false);
  const source = await tx.templateVersion.findUniqueOrThrow({ where: { id: oldId }, select: { formSchema: true } });
  const previousFields = fieldsIn(source.formSchema);
  const previous = new Map(previousFields.map((field) => [field.key, field.type]));
  const compatible = fieldsIn(version.formSchema).filter((field) => previous.get(field.key) === field.type);
  const data = formInputs(previousFields, values);
  const formData: Record<string, string> = {};
  for (const field of compatible) {
    const value = data[field.key];
    if (typeof value === "string" && dynamicValues([field], false).safeParse({ [field.key]: value }).success) formData[field.key] = value;
  }
  return { templateVersionId: version.id, formData: storedValues(compatible, formData), attachmentKeys: compatible.filter((field) => field.type === "attachment").map(({ key }) => key) };
}

export async function templateEditorOptions() {
  const [departments, users] = await Promise.all([
    departmentOptions(),
    db.user.findMany({ where: { status: "ACTIVE" }, orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, username: true } }),
  ]);
  return { departments, users: users.map(({ id, name, username }) => ({ id: String(id), name: `${name}（${username}）` })) };
}
