# 代码结构与职责

沿用设计 §3.3 的根目录 App Router 单体布局。Web 与 Android WebView 访问同一套 HTTP 接口，数据库连接、身份鉴别和审批事务均在服务端运行。

| 已有路径 | 当前职责 |
| --- | --- |
| `app/layout.tsx`、`app/page.tsx`、`app/globals.css` | 中文根布局、初始化首页、Tailwind 样式 |
| `app/api/health/route.ts` | 读取已迁移的部门表，返回服务就绪状态 |
| `lib/db.ts` | 服务端 Prisma 客户端，热更新期间复用连接 |
| `prisma/schema.prisma`、`prisma/migrations/`、`prisma/seed.ts` | 首批 departments、roles 模型、迁移与幂等种子。其余设计表按业务阶段追加迁移 |
| `docker/`、`.env.example` | Node 22 构建、MySQL、独立迁移任务、应用、Mailpit 与本地配置 |
| `package.json`、`package-lock.json`、`tsconfig.json` | npm 命令、依赖锁与严格类型检查 |
| `docs/` | 课程要求、设计及配图、工程结构与里程碑 |

## 后续模块

下列目录在对应功能开始时创建。路由组不进入 URL，如 `app/(app)/todos/page.tsx` 对应 `/todos`。

| 阶段 | 位置 | 开发内容 |
| --- | --- | --- |
| M1 | `app/(auth)/{login,register}/`、`app/(app)/{dashboard,profile,admin}/`、`app/api/{auth,me,admin}/` | 注册登录、个人资料、组织管理；middleware.ts 做页面登录跳转 |
| M1 | `lib/auth.ts`、`lib/rbac.ts`、`lib/services/{users,admin}.ts` | 会话、账号状态、角色与数据范围、管理员变更审计 |
| M2 | `app/(app)/{applications,todos,done,notifications}/`、`app/api/{applications,approvals,todos,done,notifications}/` | 差旅、待办与已办、时间线和站内通知 |
| M3 | `app/api/files/`、`components/finance/` | 采购与报销表单、报价和票据上传、授权预览及下载 |
| M2 | `lib/services/{applications,workflow,notifications}.ts`、`lib/schemas/travel.ts` | 数据范围、差旅校验与整数分转换、审批事务、快照和落库通知 |
| M3 | `lib/services/{finance,files,file-storage,application-access}.ts`、`lib/schemas/finance.ts` | 采购和报销校验、按分重算、关联申请权限、私有附件存储 |
| M2–M4 | `components/{ui,forms,workflow}/`、`lib/schemas/` | shadcn/ui、react-hook-form 表单与时间线、前后端共享的 Zod 校验 |
| M4 | `app/(app)/admin/templates/`、`app/api/templates/`、`lib/services/templates.ts` | 按作业第 6 项，由本人独立编码自定义流程模块并与审批引擎对接 |
| M5 | `app/(app)/notifications/`、`app/api/{notifications,stats}/`、`lib/notify.ts`、`lib/services/{notifications,stats}.ts` | 本人通知、SSE、邮件和授权范围统计；图表进入 dashboard |
| M5 | `capacitor.config.ts`、`android/` | 复用响应式页面的 Android 工程，验收 APK 和拍照上传 |
| M2 | `tests/m2-workflow.mjs` | 在独立 MySQL 上通过 HTTP 验证分角色审批、阈值、通知和并发 |
| M3 | `tests/m3-procurement-expenses.mjs` | 在独立 MySQL 上验证采购、报销、关联申请、附件边界和跨部门访问 |

## 一次审批的调用路径

页面与 Route Handler 共用业务服务。批准接口识别会话、校验入参，调用 `lib/services/workflow.ts`。服务在事务内锁定申请，复核当前节点、本人待办和自审限制，再改写节点、待办和申请，追加审批日志及站内通知。M5 将在事务提交后追加 SSE 和邮件。附件存于私有 `uploads/` 卷中，经带权限校验的接口读取。
