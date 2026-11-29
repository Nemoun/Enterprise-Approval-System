# 企业审批系统

Next.js 15 App Router、TypeScript、Tailwind CSS、Prisma 与 MySQL 8.0 组成全栈单体。当前版本提供账号注册、个人资料、会话，以及管理员对部门、用户、角色和数据访问权限的管理。

参阅[原始设计文档](docs/设计文档.md)、[代码结构](docs/code-structure.md)和[开发里程碑](docs/milestones.md)。

## 本机启动

使用 Node.js 22.13 或更高的 22.x 版本、npm 和 MySQL 8.0。在项目根目录执行以下 PowerShell 命令。

```powershell
Copy-Item .env.example .env
npm ci
npm run db:generate
```

准备项目专用的 MySQL 空库和有迁移权限的账号，把 `.env` 中的 DATABASE_URL 改为实际连接串。示例默认连接宿主机 3306；从宿主机连接 Compose 的数据库时使用 3307。密码中的特殊字符需做 URL 编码。

```powershell
npm run db:validate
npm run db:migrate
npm run db:seed
npm run dev
```

访问 [首页](http://localhost:3000) 和 [数据库就绪检查](http://localhost:3000/api/health)。部门表可读时返回 HTTP 200 和 `{"status":"ready"}`，否则返回 503。重复运行种子应仍是 3 个部门、5 种角色。运行 `npm run typecheck` 和 `npm run build` 检查生产构建。

## 初始化首个管理员

完成迁移和种子后，在本机 `.env` 临时设置 `BOOTSTRAP_ADMIN_PASSWORD`，使用至少 12 个字符且不超过 72 字节的独立密码。用户名默认为 `admin`，可通过 `BOOTSTRAP_ADMIN_USERNAME` 指定。执行以下命令后从 `.env` 移除这两个变量。

```powershell
npm.cmd run db:bootstrap-admin
```

访问 [登录页](http://localhost:3000/login) 进入组织管理。注册时选的部门是申请加入的部门，管理员确认时决定实际归属，并授予默认员工角色。待确认账号可以登录查看资料。企业范围查询、部门统计、申请正文和票据分别授权，授予管理员角色不会附带这些数据权限。

开发或演示时可使用本地 HTTP。生产反向代理部署使用 HTTPS，设置与浏览器访问地址一致的 `APP_ORIGIN`，例如 `https://approval.example.org`，省略末尾斜杠。生产会话 Cookie 默认启用 Secure。Compose 示例为本地 HTTP 演示，通过变量关闭 Secure。

## M2 差旅审批验收

开发库升级到 M2 时，先停止开发服务，执行 `npm.cmd run db:migrate`、`npm.cmd run db:generate`、`npm.cmd run db:seed`，再启动应用。已有管理员可直接使用。

1. 准备已确认的申请人、本部门负责人、财务审批人和企业负责人。给负责人分配申请人所在部门的「部门负责人」角色，审批账号与申请账号分开使用。
2. 在「差旅申请」保存并提交一笔低于 ¥5,000 的预算，依次登录部门负责人和财务账号，从「待办」批准。「已办」显示处理记录，申请人收到通过通知。
3. 提交一笔恰好达到 ¥5,000 的预算。财务通过后应激活企业负责人节点。管理员可在「组织管理」修改阈值。申请详情显示提交时的人员与阈值。
4. 分别演示填写理由驳回、本人撤回及复制为新草稿。新草稿的编号独立，详情可以回到原申请。
5. 同时打开两个会话，对同一版本执行批准与撤回。只有先完成的操作生效，另一会话收到状态变更提示。检查通知可标为已读，未分配审批或数据授权的跨部门用户无法查看详情。

在空白测试库 `approval_m2_test`（或带后缀的 `approval_m2_test_<后缀>`）应用迁移并运行种子。以该库连接串作为 `DATABASE_URL` 启动测试服务，例如使用 `npm.cmd run dev -- --hostname 127.0.0.1 --port 3100`。在另一终端设置 `M2_TEST_DATABASE_URL` 为同一个连接串、`M2_TEST_ORIGIN` 为服务地址，再运行 `node tests/m2-workflow.mjs`。测试会在专用库创建账号、申请和审批记录。每次验收使用新的空测试库。

## 容器启动

准备好根目录的 `.env` 后执行以下命令。Compose 从 MYSQL_* 变量生成容器连接串，本地演示可使用示例的字母、数字和下划线口令。

```powershell
docker compose --env-file .env -f docker/docker-compose.yml up --build -d
docker compose --env-file .env -f docker/docker-compose.yml ps -a
```

MySQL 就绪后，migrate 执行迁移与种子并退出，随后 app 在 3000 端口启动。Mailpit 收件箱使用本机 8025 端口。数据与私有附件分别挂载命名卷。停止服务用 `docker compose --env-file .env -f docker/docker-compose.yml down`。