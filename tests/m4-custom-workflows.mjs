import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const origin = new URL(process.env.M4_TEST_ORIGIN ?? "http://127.0.0.1:3100");
const database = new URL(process.env.M4_TEST_DATABASE_URL ?? "mysql://127.0.0.1/no_test_database");
const loopback = ["localhost", "127.0.0.1"];
if (!loopback.includes(origin.hostname) || !loopback.includes(database.hostname)
  || !/^\/approval_m4_test(?:_\w+)?$/.test(database.pathname)) {
  throw new Error("Use a local app and a disposable MySQL database named approval_m4_test.");
}
const db = new PrismaClient({ datasourceUrl: database.href });
const password = randomBytes(24).toString("hex");
const prefix = randomBytes(5).toString("hex");

async function request(path, expected, session, body, method = "GET") {
  const headers = { origin: origin.origin };
  if (session) headers.cookie = session;
  if (body && !(body instanceof FormData)) headers["content-type"] = "application/json";
  const response = await fetch(new URL(path, origin), {
    method, headers, body: body instanceof FormData ? body : body && JSON.stringify(body), redirect: "manual",
  });
  if (expected !== undefined && response.status !== expected) {
    const error = await response.json().catch(() => null);
    assert.fail(method + " " + path + " expected " + expected + " got " + response.status + " " + (error?.error?.code ?? ""));
  }
  return response;
}

const get = async (path, session) => (await request(path, 200, session)).json();
const post = (path, status, session, body) => request(path, status, session, body, "POST");
const put = (path, status, session, body) => request(path, status, session, body, "PUT");
const applications = "/api/applications";
const templates = "/api/templates";

async function fixture(department, label, roleCode) {
  const username = prefix + "_" + label;
  const role = await db.role.findUniqueOrThrow({ where: { code: roleCode } });
  const user = await db.user.create({ data: {
    username, name: label, email: username + "@example.invalid", passwordHash: await hash(password, 10),
    departmentId: department.id, status: "ACTIVE",
    roles: { create: { roleId: role.id, departmentId: roleCode === "DEPT_MANAGER" ? department.id : null } },
  } });
  const login = await post("/api/auth/login", 204, undefined, { username, password });
  return { id: String(user.id), session: login.headers.get("set-cookie").split(";")[0] };
}

async function task(session, applicationId) {
  return (await get("/api/todos", session)).list.find(({ application }) => application.id === applicationId);
}

async function act(session, app, command, body = {}) {
  const assignment = await task(session, app);
  assert.ok(assignment, "Expected a current approval assignment");
  await post(`/api/approvals/${assignment.id}/${command}`, 204, session, body);
}

async function upload(session, app, fieldKey, expected) {
  const form = new FormData();
  form.set("applicationId", app);
  form.set("usage", "CUSTOM_FIELD");
  form.set("fieldKey", fieldKey);
  form.set("file", new Blob(["%PDF-1.4 fixture"], { type: "application/pdf" }), "proof.pdf");
  const response = await post("/api/files", expected, session, form);
  if (expected === 201) return (await response.json()).id;
}

async function run() {
  const [department, other] = await db.department.findMany({ take: 2, orderBy: { id: "asc" } });
  assert.ok(department && other, "Seed the test database first.");
  const { session: employee } = await fixture(department, "applicant", "EMPLOYEE");
  const { session: outsider } = await fixture(other, "outsider", "EMPLOYEE");
  const { session: manager } = await fixture(department, "manager", "DEPT_MANAGER");
  const { id: firstId, session: first } = await fixture(department, "original", "EMPLOYEE");
  const { id: secondId, session: second } = await fixture(department, "replacement", "EMPLOYEE");
  const { id: adminId, session: admin } = await fixture(department, "admin", "ADMIN");
  const { session: otherAdmin } = await fixture(department, "other_admin", "ADMIN");

  const config = {
    name: "请假审批", description: "适用于本部门请假", departments: [String(department.id)],
    fields: [
      { key: "subject", label: "简述", type: "text", required: true, validation: { maxLength: 12 } },
      { key: "reason", label: "详细事由", type: "textarea", required: true },
      { key: "days", label: "天数", type: "number", required: true, validation: { min: 0.5, max: 10 } },
      { key: "cost", label: "金额", type: "amount", required: false, validation: { min: 0, max: 50.25 } },
      { key: "start", label: "起始日期", type: "date", required: true },
      { key: "kind", label: "假别", type: "radio", required: true, options: ["事假", "年假"] },
      { key: "proof", label: "凭证", type: "attachment", required: true },
    ],
    nodes: [
      { name: "部门初审", rule: { type: "DEPT_MANAGER" } },
      { name: "人事复核", rule: { type: "USER", userId: firstId } },
    ],
  };
  await post(templates, 403, employee, config);
  await post(templates, 400, admin, { ...config, fields: [config.fields[0], config.fields[0]] });
  await post(templates, 400, admin, { ...config, nodes: [{ name: "非法角色", rule: { type: "ROLE", roleCode: "ADMIN" } }] });
  const { id } = await (await post(templates, 201, admin, { ...config, nodes: config.nodes.slice(0, 1) })).json();
  const root = templates + "/" + id;
  const managed = () => get(root + "?manage=1", admin);
  const list = async (session) => (await get(templates, session)).list;
  await request(root + "?manage=1", 403, employee);
  await request("/admin/templates/" + id, 307, employee);
  let info = await managed();
  await post(root + "/status", 400, admin, { enabled: true });
  await post(root + "/publish", 400, admin, { versionId: info.base.id, revision: info.base.revision });
  await put(root, 204, admin, { ...config, baseId: info.base.id, revision: info.base.revision });
  info = await managed();
  await post(root + "/publish", 409, admin, { versionId: info.base.id, revision: info.base.revision - 1 });
  await post(root + "/publish", 204, admin, { versionId: info.base.id, revision: info.base.revision });
  assert.equal((await list(employee)).length, 0);
  await post(root + "/status", 204, admin, { enabled: true });
  const [v1] = await list(employee);
  assert.equal(v1.versionNo, 1);
  assert.equal((await list(outsider)).length, 0);
  await request(root, 404, outsider);
  const page = await (await request("/applications/new?type=CUSTOM&template=" + id, 200, employee)).text();
  assert.ok(page.includes("请假审批") && page.includes("详细事由") && page.includes("年假"));

  const values = { subject: "回家", reason: "家庭事务", days: "1.5", cost: "50.25", start: "2026-12-10", kind: "事假" };
  const draft = { type: "CUSTOM", title: "请假申请", templateVersionId: v1.versionId, values };
  await post(applications, 409, outsider, draft);
  await post(applications, 400, employee, { ...draft, values: { ...values, days: "0.1" } });
  await post(applications, 400, employee, { ...draft, values: { ...values, cost: "50.26" } });
  await post(applications, 400, employee, { ...draft, values: { ...values, start: "2026-02-30" } });
  await post(applications, 400, employee, { ...draft, values: { ...values, proof: "1" } });
  const oldId = (await (await post(applications, 201, employee, { ...draft, values: {} })).json()).id;
  const old = applications + "/" + oldId;
  await post(old + "/submit", 400, employee);
  await put(old, 204, employee, draft);
  await post(old + "/submit", 400, employee);
  await upload(employee, oldId, "subject", 404);
  const evidence = await upload(employee, oldId, "proof", 201);
  await post(old + "/submit", 204, employee);
  const snapshot = (await get(old, employee)).snapshot;
  assert.equal(snapshot.template.versionNo, 1);
  assert.equal((await db.application.findUniqueOrThrow({ where: { id: BigInt(oldId) } })).formData.cost, 5025);
  assert.equal((await get(old, employee)).custom.values.cost, "50.25");
  assert.equal(snapshot.steps[1].assignees[0].id, firstId);
  await request(`/api/files/${evidence}/preview?applicationId=${oldId}`, 404, outsider);
  await (await request(`/api/files/${evidence}/preview?applicationId=${oldId}`, 200, manager)).arrayBuffer();
  assert.equal(await task(first, oldId), undefined);
  const staleId = (await (await post(applications, 201, employee, draft)).json()).id;

  info = await managed();
  const v2Config = {
    ...config, name: "请假审批新版",
    fields: config.fields.map((field) => field.key === "kind" ? { ...field, options: ["病假", "调休"] } : field),
    nodes: [{ name: "新审核人", rule: { type: "USER", userId: secondId } }, config.nodes[0]],
    baseId: info.base.id, revision: info.base.revision,
  };
  const concurrent = await Promise.all([put(root, undefined, admin, v2Config), put(root, undefined, otherAdmin, v2Config)]);
  assert.deepEqual(concurrent.map(({ status }) => status).sort(), [204, 409]);
  info = await managed();
  assert.equal(info.versions.filter(({ status }) => status === "DRAFT").length, 1);
  await post(root + "/publish", 204, admin, { versionId: info.base.id, revision: info.base.revision });
  const [v2] = await list(employee);
  assert.equal(v2.versionNo, 2);
  assert.deepEqual((await get(old, employee)).snapshot, snapshot);
  assert.equal((await get(old, employee)).custom.name, "请假审批");
  assert.equal((await managed()).versions.find(({ versionNo }) => versionNo === 1).status, "ARCHIVED");
  await post(applications + "/" + staleId + "/submit", 409, employee);

  await act(manager, oldId, "approve");
  assert.equal(await task(second, oldId), undefined);
  await act(first, oldId, "reject", { comment: "请更新假别" });
  const copy = (await (await post(old + "/reapply", 201, employee)).json()).id;
  const copied = await get(applications + "/" + copy, employee);
  assert.equal(copied.custom.versionNo, 2);
  assert.equal(copied.custom.values.subject, "回家");
  assert.equal(copied.custom.values.kind, undefined);
  assert.equal(copied.files[0].id, evidence);
  await put(applications + "/" + copy, 204, employee, { ...draft, templateVersionId: v2.versionId, values: { ...values, kind: "病假" } });
  await post(applications + "/" + copy + "/submit", 204, employee);
  const newSnapshot = (await get(applications + "/" + copy, employee)).snapshot;
  assert.equal(newSnapshot.steps[0].assignees[0].id, secondId);

  await post(root + "/status", 204, admin, { enabled: false });
  assert.equal((await list(employee)).length, 0);
  await post(applications, 409, employee, { ...draft, templateVersionId: v2.versionId });
  await act(second, copy, "approve");
  await act(manager, copy, "approve");
  assert.equal((await get(applications + "/" + copy, employee)).status, "APPROVED");
  assert.ok((await get("/api/notifications", employee)).list.some(({ applicationId, type }) => applicationId === copy && type === "APPROVED"));
  assert.equal(await db.processInstance.count({ where: { applicationId: BigInt(copy), templateVersionId: BigInt(v2.versionId) } }), 1);
  assert.ok(await db.auditLog.count({ where: { operatorId: BigInt(adminId), targetType: "TEMPLATE", targetId: BigInt(id), action: "PUBLISH" } }) === 2);
}

try {
  await run();
  console.log("M4 custom template and approval integration passed.");
} finally {
  await db.$disconnect();
}
