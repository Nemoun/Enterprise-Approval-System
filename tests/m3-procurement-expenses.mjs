import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";

const origin = new URL(process.env.M3_TEST_ORIGIN ?? "http://127.0.0.1:3100");
const database = new URL(process.env.M3_TEST_DATABASE_URL ?? "mysql://127.0.0.1/no_test_database");
const loopback = ["localhost", "127.0.0.1"];
if (!loopback.includes(origin.hostname) || !loopback.includes(database.hostname) || !/^\/approval_m3_test(?:_\w+)?$/.test(database.pathname)) {
  throw new Error("Use a local app and a disposable MySQL database named approval_m3_test.");
}
const db = new PrismaClient({ datasourceUrl: database.href });
const prefix = randomBytes(5).toString("hex");
const password = randomBytes(24).toString("hex");
const base = "/api/applications";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII=", "base64");
const pdf = Buffer.from("%PDF-1.4\n% receipt\n%%EOF");
const mib = 1024 * 1024;

async function request(path, status, { session, method = "GET", body } = {}) {
  const headers = { origin: origin.origin };
  if (session) headers.cookie = session;
  if (body && !(body instanceof FormData)) headers["content-type"] = "application/json";
  const response = await fetch(new URL(path, origin), {
    method, headers, body: body instanceof FormData ? body : body && JSON.stringify(body), redirect: "manual",
  });
  if (response.status !== status) {
    const failure = await response.json().catch(() => null);
    assert.fail(method + " " + path + ": expected " + status + ", got " + response.status + " " + (failure?.error?.code ?? ""));
  }
  return response;
}

const send = (path, status, session, body, method = "POST") => request(path, status, { method, session, body });
const json = async (request) => (await request).json();
const create = async (session, data) => (await json(send(base, 201, session, data))).id;
const detail = (session, id) => json(request(base + "/" + id, 200, { session }));
const submit = (session, id, expected = 204) => send(base + "/" + id + "/submit", expected, session);
const save = (session, id, data, expected = 204) => send(base + "/" + id, expected, session, data, "PUT");

async function approve(session, id) {
  const { list } = await json(request("/api/todos", 200, { session }));
  const assignment = list.find((row) => row.application.id === id);
  assert.ok(assignment, "Expected assigned review");
  await send("/api/approvals/" + assignment.id + "/approve", 204, session, {});
}

async function upload(session, app, usage, bytes, expected, extra = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ applicationId: app, usage, ...extra })) data.set(key, value);
  data.set("file", new Blob([bytes], { type: "application/octet-stream" }), "fixture.bin");
  const response = await send("/api/files", expected, session, data);
  if (expected === 201) return (await response.json()).id;
}

function proof(id, app, mode = "preview") {
  return `/api/files/${id}/${mode}?applicationId=${app}`;
}

async function run() {
  const [department, other] = await db.department.findMany({ take: 2, orderBy: { id: "asc" } });
  assert.ok(department && other, "Seed the test database first.");
  const passwordHash = await hash(password, 10);
  async function fixture(label, code, dept = department.id) {
    const username = prefix + "_" + label;
    const role = await db.role.findUniqueOrThrow({ where: { code } });
    const user = await db.user.create({ data: {
      username, name: label, email: username + "@example.invalid", passwordHash, departmentId: dept, status: "ACTIVE",
      roles: { create: { roleId: role.id, departmentId: code === "DEPT_MANAGER" ? dept : null } },
    } });
    const result = await send("/api/auth/login", 204, undefined, { username, password });
    return { id: String(user.id), session: result.headers.get("set-cookie").split(";")[0] };
  }
  const { session: owner } = await fixture("owner", "EMPLOYEE");
  const { session: manager } = await fixture("manager", "DEPT_MANAGER");
  const { session: finance } = await fixture("finance", "FINANCE");
  const { session: head } = await fixture("head", "HEAD");
  const { session: outsider } = await fixture("outsider", "EMPLOYEE", other.id);
  const admin = await fixture("admin", "ADMIN");
  const grantAdmin = await fixture("grant_admin", "ADMIN");
  await send("/api/admin/configs", 204, admin.session, { purchaseThreshold: "5000.00" }, "PUT");

  const purchase = {
    type: "PURCHASE", title: "采购验收", reason: "采购办公用品", expectedArrivalDate: "2026-12-20", budget: "6000.00",
    items: [{ name: "白纸", unit: "箱", quantity: 2, unitPrice: "1000" }, { name: "打印机", unit: "台", quantity: 1, unitPrice: "3000" }],
    quotes: [
      { supplierName: "供应商甲", quoteDate: "2026-12-01", quoteAmount: "5000", detail: "报价邮件", link: "https://example.invalid/quote" },
      { supplierName: "供应商乙", quoteDate: "2026-12-01", quoteAmount: "5100", detail: "报价单" },
    ], chosenQuoteIndex: 1,
  };
  const pid = await create(owner, { ...purchase, items: purchase.items.slice(0, 1) });
  await submit(owner, pid, 400);
  let result = await detail(owner, pid);
  const quotes = purchase.quotes.map((quote, index) => ({ ...quote, id: result.purchase.quotes[index].id }));
  await save(owner, pid, { ...purchase, quotes });
  await submit(owner, pid, 400);
  const quoteId = quotes[0].id;
  await upload(owner, pid, "QUOTE_SCREENSHOT", pdf, 415, { quoteId });
  const image = await upload(owner, pid, "QUOTE_SCREENSHOT", png, 201, { quoteId });
  await submit(owner, pid, 400);
  await save(owner, pid, { ...purchase, quotes, choiceReason: "供货期更短" });
  assert.equal((await detail(owner, pid)).files[0].id, image);
  await submit(owner, pid);
  result = await detail(owner, pid);
  assert.equal(result.snapshot.thresholdCents, "500000");
  assert.equal(result.totalAmountCents, 500000);
  assert.equal(result.nodes.length, 3);
  await request(proof(image, pid), 404, { session: outsider });
  await request(proof(image, pid, "download"), 404, { session: outsider });
  const imageResponse = await request(proof(image, pid), 200, { session: manager });
  assert.equal(imageResponse.headers.get("content-type"), "image/png");
  assert.equal(imageResponse.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png);
  await approve(manager, pid);
  await approve(finance, pid);
  await approve(head, pid);
  assert.equal((await detail(owner, pid)).status, "APPROVED");

  const single = {
    ...purchase, title: "单一来源", items: purchase.items.map((item) => ({ ...item, unitPrice: "1.00" })),
    quotes: [{ supplierName: "唯一供应商", quoteDate: "2026-12-01", detail: "原厂授权，报价见列明明细" }], chosenQuoteIndex: 0,
  };
  const sid = await create(owner, single);
  await submit(owner, sid, 400);
  const singleQuote = (await detail(owner, sid)).purchase.quotes[0];
  await save(owner, sid, { ...single, quotes: [{ ...single.quotes[0], id: singleQuote.id }], singleSourceReason: "需要原厂配件" });
  await submit(owner, sid);
  assert.equal((await detail(owner, sid)).nodes.length, 2);

  const types = await db.expenseType.findMany({ take: 3, orderBy: { id: "asc" } });
  const expense = {
    type: "EXPENSE", title: "报销验收", description: "采购相关费用", linkedApplicationId: pid,
    items: types.map((type, index) => ({ typeId: String(type.id), occurredDate: "2026-12-01", purpose: "测试费用 " + index,
      amount: ["0.10", "0.20", "5.25"][index], noReceipt: index > 0, noReceiptReason: index === 1 ? "公共交通未提供凭证" : "" })),
  };
  await send(base, 400, outsider, expense);
  await send(base, 400, owner, { ...expense, linkedApplicationId: sid });
  const eid = await create(owner, { ...expense, items: expense.items.slice(0, 2) });
  await submit(owner, eid, 400);
  await save(owner, eid, expense);
  result = await detail(owner, eid);
  const itemId = result.expense.items[0].id;
  const receipt = await upload(owner, eid, "EXPENSE_ITEM", pdf, 201, { itemId, receiptNo: "A100" });
  await upload(owner, eid, "EXPENSE_ITEM", png, 409, { itemId, receiptNo: "a100" });
  await upload(owner, eid, "EXPENSE_ITEM", pdf, 409, { itemId, receiptNo: "A200" });
  await upload(outsider, eid, "EXPENSE_ITEM", png, 404, { itemId });
  await submit(owner, eid, 400);
  const withIds = expense.items.map((item, index) => ({ ...item, id: result.expense.items[index].id, noReceiptReason: index ? "暂无票据" : "" }));
  await save(owner, eid, { ...expense, items: withIds });
  assert.equal((await detail(owner, eid)).totalAmountCents, 555);
  const { session: newReviewer } = await fixture("new_finance", "FINANCE");
  await submit(owner, eid);
  await upload(owner, eid, "GENERAL_ATTACHMENT", png, 409);
  const downloads = await request(proof(receipt, eid, "download"), 200, { session: manager });
  assert.ok(downloads.headers.get("content-disposition").startsWith("attachment;"));
  assert.deepEqual(Buffer.from(await downloads.arrayBuffer()), pdf);
  await request(proof(receipt, eid), 404, { session: outsider });
  await send("/api/admin/grants", 201, grantAdmin.session, { userId: admin.id, permission: "VIEW_APPLICATION_CONTENT", scope: "application:" + eid });
  assert.equal((await detail(admin.session, eid)).receiptsRestricted, true);
  await request(proof(receipt, eid), 404, { session: admin.session });
  await send("/api/admin/grants", 201, grantAdmin.session, { userId: admin.id, permission: "VIEW_RECEIPT", scope: "application:" + eid });
  await (await request(proof(receipt, eid), 200, { session: admin.session })).arrayBuffer();
  const html = await (await request("/applications/" + eid, 200, { session: manager })).text();
  assert.ok(html.includes("无票支出") && html.includes("暂无票据"));
  await request(base + "/" + pid, 404, { session: newReviewer });
  await approve(manager, eid);
  assert.equal((await detail(newReviewer, pid)).status, "APPROVED");
  await save(newReviewer, pid, { ...purchase, quotes }, 404);
  await approve(finance, eid);
  assert.equal((await detail(owner, eid)).status, "PENDING");
  await approve(head, eid);
  assert.equal((await detail(owner, eid)).status, "APPROVED");

  const rejected = await create(owner, { ...expense, title: "复制报销验收", items: withIds.map(({ id: _id, ...item }) => ({ ...item, noReceipt: false })) });
  const rejectedItems = (await detail(owner, rejected)).expense.items;
  const retained = await upload(owner, rejected, "EXPENSE_ITEM", pdf, 201, { itemId: rejectedItems[0].id });
  await upload(owner, rejected, "EXPENSE_ITEM", png, 201, { itemId: rejectedItems[1].id });
  await upload(owner, rejected, "EXPENSE_ITEM", Buffer.from("%PDF-1.4 unique"), 201, { itemId: rejectedItems[2].id });
  await submit(owner, rejected);
  const todos = await json(request("/api/todos", 200, { session: manager }));
  const rejectedTask = todos.list.find(({ application }) => application.id === rejected);
  await send("/api/approvals/" + rejectedTask.id + "/reject", 204, manager, { comment: "请补充费用用途" });
  const copy = (await json(send(base + "/" + rejected + "/reapply", 201, owner))).id;
  const copied = await detail(owner, copy);
  assert.equal(copied.parentId, rejected);
  assert.notEqual(copied.expense.items[0].id, rejectedItems[0].id);
  assert.ok(copied.files.some((file) => file.id === retained && file.itemId === copied.expense.items[0].id));
  await send("/api/files/" + retained + "?applicationId=" + copy, 204, owner, undefined, "DELETE");
  await request(proof(retained, copy), 404, { session: owner });
  await (await request(proof(retained, rejected), 200, { session: owner })).arrayBuffer();

  const travel = {
    title: "附件边界验收", origin: "杭州", destination: "上海",
    startTime: "2026-12-10T12:00", endTime: "2026-12-10T13:00", purpose: "测试", budget: "0.00",
  };
  const fileLimit = await create(owner, travel);
  await upload(owner, fileLimit, "GENERAL_ATTACHMENT", Buffer.from("unknown"), 415);
  for (let index = 0; index < 20; index++) await upload(owner, fileLimit, "GENERAL_ATTACHMENT", png, 201);
  await upload(owner, fileLimit, "GENERAL_ATTACHMENT", png, 413);
  assert.equal((await detail(owner, fileLimit)).files.length, 20);
  await send(base + "/" + fileLimit, 204, owner, undefined, "DELETE");
  const sizeLimit = await create(owner, travel);
  const large = Buffer.alloc(10 * mib);
  pdf.copy(large);
  await upload(owner, sizeLimit, "GENERAL_ATTACHMENT", Buffer.concat([large, Buffer.alloc(1)]), 413);
  for (let index = 0; index < 10; index++) await upload(owner, sizeLimit, "GENERAL_ATTACHMENT", large, 201);
  await upload(owner, sizeLimit, "GENERAL_ATTACHMENT", png, 413);
  assert.equal((await detail(owner, sizeLimit)).files.reduce((sum, file) => sum + file.sizeBytes, 0), 100 * mib);
  await send(base + "/" + sizeLimit, 204, owner, undefined, "DELETE");
}

try {
  await run();
  console.log("M3 procurement, expenses and attachment integration passed.");
} finally {
  await db.$disconnect();
}
