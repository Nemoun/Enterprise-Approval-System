import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const origin = new URL(process.env.M2_TEST_ORIGIN ?? "http://127.0.0.1:3100");
const database = new URL(process.env.M2_TEST_DATABASE_URL ?? "mysql://127.0.0.1/no_test_database");
const loopback = ["localhost", "127.0.0.1"];
if (!loopback.includes(origin.hostname) || !loopback.includes(database.hostname) || !/^\/approval_m2_test(?:_\w+)?$/.test(database.pathname)) {
  throw new Error("Use a local app and a disposable MySQL database named approval_m2_test.");
}
const db = new PrismaClient({ datasourceUrl: database.href });
const password = randomBytes(24).toString("hex");
const prefix = randomBytes(5).toString("hex");

async function request(path, expected, options = {}) {
  const { session, method = "GET", body } = options;
  const headers = { origin: origin.origin };
  if (session) headers.cookie = session;
  if (body) headers["content-type"] = "application/json";
  const response = await fetch(new URL(path, origin), {
    method, headers, body: body && JSON.stringify(body), redirect: "manual",
  });
  if (expected !== undefined) assert.equal(response.status, expected, method + " " + path);
  return response;
}

async function run() {
  const [department, otherDepartment] = await db.department.findMany({ orderBy: { id: "asc" }, take: 2 });
  assert.ok(department && otherDepartment, "Seed the disposable database first.");
  const passwordHash = await hash(password, 10);
  async function fixture(label, roleCode, departmentId = department.id, scope = null) {
    const username = prefix + "_" + label;
    const role = await db.role.findUniqueOrThrow({ where: { code: roleCode } });
    const user = await db.user.create({ data: {
      username, name: label, email: username + "@example.invalid", passwordHash, departmentId, status: "ACTIVE",
      roles: { create: { roleId: role.id, departmentId: scope } },
    } });
    const response = await request("/api/auth/login", 204, { method: "POST", body: { username, password } });
    return { user, session: response.headers.get("set-cookie").split(";")[0] };
  }
  const employee = await fixture("applicant", "EMPLOYEE");
  const manager = await fixture("manager", "DEPT_MANAGER", department.id, department.id);
  const finance = await fixture("finance_one", "FINANCE");
  const peer = await fixture("finance_two", "FINANCE");
  const head = await fixture("head", "HEAD");
  const outsider = await fixture("outsider", "DEPT_MANAGER", otherDepartment.id, otherDepartment.id);
  const admin = await fixture("admin", "ADMIN");
  const session = employee.session;
  const base = "/api/applications";
  const draft = { title: "差旅验收", origin: "杭州", destination: "上海",
    startTime: "2026-12-10T23:30", endTime: "2026-12-11T00:30", purpose: "项目会议", budget: "4999.99",
  };
  const send = (path, status, cookie, body, method = "POST") => request(path, status, { session: cookie, method, body });
  const detail = async (id, cookie = session) => (await request(base + "/" + id, 200, { session: cookie })).json();
  const create = async (budget) => (await (await send(base, 201, session, { ...draft, budget })).json()).id;
  const todo = async (cookie, appId) => (await (await request("/api/todos", 200, { session: cookie })).json())
    .list.find(({ application }) => application.id === appId);
  const notify = async (cookie) => (await (await request("/api/notifications", 200, { session: cookie })).json());
  const action = (task, type, status, cookie, body = {}) => send("/api/approvals/" + task.id + "/" + type, status, cookie, body);
  const submit = (id) => send(base + "/" + id + "/submit", 204, session);

  await send("/api/admin/configs", 204, admin.session, { travelThreshold: "5000.00" }, "PUT");
  await send(base, 400, session, { ...draft, budget: "-1.00" });
  await send(base, 400, session, { ...draft, endTime: "2026-12-10T23:29" });
  await send(base, 400, session, { ...draft, applicantId: String(manager.user.id) });
  const discarded = await create("0.00");
  await send(base + "/" + discarded, 204, session, undefined, "DELETE");
  await request(base + "/" + discarded, 404, { session });
  const low = await create("4999.99");
  await send(base + "/" + low, 204, session, { ...draft, title: "已编辑的差旅" }, "PUT");
  assert.equal((await detail(low)).title, "已编辑的差旅");
  assert.equal((await detail(low)).travel.durationDays, 2);
  await request(base + "/" + low, 404, { session: manager.session });
  await submit(low);
  await send(base + "/" + low + "/submit", 409, session);
  assert.equal((await detail(low)).nodes.length, 2);
  assert.equal(await todo(finance.session, low), undefined);
  await request(base + "/" + low, 404, { session: finance.session });
  await request(base + "/" + low, 404, { session: admin.session });
  await request(base + "/" + low, 404, { session: outsider.session });
  await send("/api/admin/grants", 201, admin.session, { userId: String(outsider.user.id), permission: "VIEW_APPLICATION_CONTENT", scope: "application:" + low });
  assert.equal((await detail(low, outsider.session)).assignmentId, null);

  const managerTask = await todo(manager.session, low);
  await action(managerTask, "approve", 404, session);
  const before = await notify(manager.session);
  const notice = before.list.find(({ applicationId, type }) => applicationId === low && type === "TODO");
  assert.equal(before.list.filter(({ applicationId, type }) => applicationId === low && type === "TODO").length, 1);
  await send("/api/notifications/" + notice.id + "/read", 404, session);
  await send("/api/notifications/" + notice.id + "/read", 204, manager.session);
  await send("/api/notifications/" + notice.id + "/read", 204, manager.session);
  assert.equal((await notify(manager.session)).list.find(({ id }) => id === notice.id).isRead, true);

  const duplicate = await Promise.all([action(managerTask, "approve", undefined, manager.session), action(managerTask, "approve", undefined, manager.session)]);
  assert.deepEqual(duplicate.map(({ status }) => status).sort(), [204, 409]);
  assert.ok((await (await request("/api/done", 200, { session: manager.session })).json()).list.some(({ id }) => id === managerTask.id));
  await action(await todo(finance.session, low), "reject", 400, finance.session, { comment: " " });
  await action(await todo(finance.session, low), "reject", 204, finance.session, { comment: "补充费用依据" });
  assert.equal((await detail(low)).status, "PENDING");
  await action(await todo(peer.session, low), "approve", 204, peer.session);
  assert.equal((await detail(low)).status, "APPROVED");
  assert.ok((await notify(session)).list.some(({ applicationId, type }) => applicationId === low && type === "APPROVED"));

  const high = await create("5000.00");
  await submit(high);
  const snapshot = (await detail(high)).snapshot;
  assert.equal(snapshot.requiresHead, true);
  assert.equal(snapshot.thresholdCents, "500000");
  assert.equal(await todo(head.session, high), undefined);
  await send("/api/admin/configs", 204, admin.session, { travelThreshold: "6000.00" }, "PUT");
  await db.user.update({ where: { id: manager.user.id }, data: { name: "改名后负责人" } });
  assert.deepEqual((await detail(high)).snapshot, snapshot);
  assert.equal((await detail(high)).nodes[0].assignments[0].assigneeName, "manager");
  await action(await todo(manager.session, high), "approve", 204, manager.session);
  const peerTask = await todo(peer.session, high);
  await action(await todo(finance.session, high), "approve", 204, finance.session);
  await action(peerTask, "approve", 409, peer.session);
  await action(await todo(head.session, high), "approve", 204, head.session);
  assert.equal((await detail(high)).status, "APPROVED");
  assert.ok((await (await request("/applications/" + high, 200, { session })).text()).includes("流转时间线"));
  assert.ok((await (await request("/notifications", 200, { session })).text()).includes("站内通知"));
  await db.user.update({ where: { id: manager.user.id }, data: { name: "manager" } });

  const failed = await create("10.00");
  await submit(failed);
  await action(await todo(manager.session, failed), "reject", 204, manager.session, { comment: "缺少行程说明" });
  assert.equal((await detail(failed)).status, "REJECTED");
  assert.ok((await notify(session)).list.some(({ applicationId, type }) => applicationId === failed && type === "REJECTED"));
  const copy = await (await send(base + "/" + failed + "/reapply", 201, session)).json();
  assert.deepEqual(await (await send(base + "/" + failed + "/reapply", 201, session)).json(), copy);
  const copied = await detail(copy.id);
  assert.equal(copied.parentId, failed);
  assert.equal(copied.versionNo, 2);
  assert.notEqual(copied.applicationNo, (await detail(failed)).applicationNo);

  const withdrawalId = await create("100.00");
  await submit(withdrawalId);
  const rev = (await detail(withdrawalId)).revision;
  await send(base + "/" + withdrawalId + "/withdraw", 204, session, { revision: rev });
  assert.equal((await detail(withdrawalId)).status, "WITHDRAWN");
  assert.equal(await todo(manager.session, withdrawalId), undefined);
  assert.ok((await notify(manager.session)).list.some(({ applicationId, type }) => applicationId === withdrawalId && type === "WITHDRAWN"));

  const race = await create("200.00");
  await submit(race);
  const raceRevision = (await detail(race)).revision;
  const raceTask = await todo(manager.session, race);
  const responses = await Promise.all([
    action(raceTask, "approve", undefined, manager.session),
    send(base + "/" + race + "/withdraw", undefined, session, { revision: raceRevision }),
  ]);
  assert.deepEqual(responses.map(({ status }) => status).sort(), [204, 409]);
  assert.equal((await detail(race)).records.filter(({ action: value }) => value !== "SUBMIT").length, 1);
  assert.equal(await db.auditLog.count({ where: { operatorId: admin.user.id, targetType: "CONFIG" } }), 2);
}

try {
  await run();
  console.log("M2 travel workflow integration passed.");
} finally {
  await db.$disconnect();
}
