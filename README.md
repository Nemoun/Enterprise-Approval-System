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

## 容器启动

准备好根目录的 `.env` 后执行以下命令。Compose 从 MYSQL_* 变量生成容器连接串，本地演示可使用示例的字母、数字和下划线口令。

```powershell
docker compose --env-file .env -f docker/docker-compose.yml up --build -d
docker compose --env-file .env -f docker/docker-compose.yml ps -a
```

MySQL 就绪后，migrate 执行迁移与种子并退出，随后 app 在 3000 端口启动。Mailpit 收件箱使用本机 8025 端口。数据与私有附件分别挂载命名卷。停止服务用 `docker compose --env-file .env -f docker/docker-compose.yml down`。