# 企业审批系统

Next.js 15 App Router、TypeScript、Tailwind CSS、Prisma 与 MySQL 8.0 组成全栈单体。支持差旅、采购、报销和自定义审批，以及组织权限、附件、查询统计和通知。Android 客户端通过 Capacitor 连接已运行的服务。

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

`npm.cmd run dev` 会在启动前自动生成 Prisma Client。

访问 [首页](http://localhost:3000) 和 [数据库就绪检查](http://localhost:3000/api/health)。部门表可读时返回 HTTP 200 和 `{"status":"ready"}`，否则返回 503。重复运行种子应仍是 3 个部门、5 种角色。运行 `npm run typecheck` 和 `npm run build` 检查生产构建。

## 初始化首个管理员

完成迁移和种子后，在本机 `.env` 临时设置 `BOOTSTRAP_ADMIN_PASSWORD`，使用至少 12 个字符且不超过 72 字节的独立密码。用户名默认为 `admin`，可通过 `BOOTSTRAP_ADMIN_USERNAME` 指定。执行以下命令后从 `.env` 移除这两个变量。

```powershell
npm.cmd run db:bootstrap-admin
```

访问 [登录页](http://localhost:3000/login) 进入组织管理。注册时选的部门是申请加入的部门，管理员确认时决定实际归属，并授予默认员工角色。待确认账号可以登录查看资料。企业范围查询、部门统计、申请正文和票据分别授权，授予管理员角色不会附带这些数据权限。

开发或演示时可使用本地 HTTP。生产反向代理部署使用 HTTPS，设置与浏览器访问地址一致的 `APP_ORIGIN`，例如 `https://approval.example.org`，省略末尾斜杠。生产会话 Cookie 默认启用 Secure。Compose 示例为本地 HTTP 演示，通过变量关闭 Secure。

## 邮件与 Android 启动

Compose 在容器内通过 `mailpit:1025` 投递测试邮件，本机收件箱为 `http://127.0.0.1:8025`。如用 `npm.cmd run dev` 启动 Web，可单独运行 `docker compose --env-file .env -f docker/docker-compose.yml up -d mailpit`，并在 `.env` 中设置 `SMTP_HOST=127.0.0.1` 和 `SMTP_PORT=1025`。真实邮箱使用实际 SMTP 服务的地址、端口、发件人 `SMTP_FROM` 和所需的认证变量 `SMTP_USER`、`SMTP_PASSWORD`。根据邮件服务配置 `SMTP_SECURE` 或 `SMTP_REQUIRE_TLS`。邮件中的跳转地址由 `APP_ORIGIN` 决定。

打包 Android 需要 JDK 21 和 Android SDK 35。HTTPS 部署使用部署地址。本地真机调试时，手机和电脑需能在同一局域网内访问，先用 `npm.cmd run dev -- --hostname 0.0.0.0` 启动 Web，浏览器和 APK 使用同一个电脑局域网地址。若设置了 `APP_ORIGIN`，使用同一地址并重启 Web 服务。

```powershell
$env:MOBILE_SERVER_URL = 'http://192.168.1.42:3000'
npm.cmd run mobile:sync
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
```

将示例地址替换成手机可访问的服务地址。可以用 `npm.cmd run mobile:open` 打开 Android Studio，生成的调试 APK 位于 `android/app/build/outputs/apk/debug/app-debug.apk`。服务地址变化后需重新同步并打包。

## 本地升级与自动化测试

已有开发库可以沿用。项目新增迁移时，先停止开发服务，再依次运行 `npm.cmd run db:migrate`、`npm.cmd run db:generate` 和 `npm.cmd run db:seed`，最后运行 `npm.cmd run dev`。

文件默认保存在项目根目录的 `uploads/`。可用 `UPLOAD_DIR` 指定非公开目录。应用通过授权接口提供预览和下载，Compose 将该目录挂载到附件卷。

集成测试各自使用新建的专用 MySQL 库。应用迁移并运行种子后，用该库的连接串作为 `DATABASE_URL` 启动测试服务，例如 `npm.cmd run dev -- --hostname 127.0.0.1 --port 3100`。在另一终端设置对应的测试变量，数据库连接串应与测试服务一致，服务地址填写 `http://127.0.0.1:3100`。

| 测试 | 数据库名 | 环境变量 | 命令 |
| --- | --- | --- | --- |
| M2 差旅审批 | `approval_m2_test` | `M2_TEST_DATABASE_URL`、`M2_TEST_ORIGIN` | `node tests/m2-workflow.mjs` |
| M3 采购、报销与附件 | `approval_m3_test` | `M3_TEST_DATABASE_URL`、`M3_TEST_ORIGIN` | `node tests/m3-procurement-expenses.mjs` |
| M4 自定义审批 | `approval_m4_test` | `M4_TEST_DATABASE_URL`、`M4_TEST_ORIGIN` | `node tests/m4-custom-workflows.mjs` |

数据库名可附加下划线和后缀。M3 和 M4 测试会上传文件，可为测试服务设置独立的 `UPLOAD_DIR`。

## 容器启动

准备好根目录的 `.env` 后执行以下命令。Compose 从 MYSQL_* 变量生成容器连接串，本地演示可使用示例的字母、数字和下划线口令。

```powershell
docker compose --env-file .env -f docker/docker-compose.yml up --build -d
docker compose --env-file .env -f docker/docker-compose.yml ps -a
```

MySQL 就绪后，migrate 执行迁移与种子并退出，随后 app 在 3000 端口启动。Mailpit 收件箱使用本机 8025 端口。数据与私有附件分别挂载命名卷。停止服务用 `docker compose --env-file .env -f docker/docker-compose.yml down`。