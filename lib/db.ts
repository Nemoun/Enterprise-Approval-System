import "server-only";
import { PrismaClient } from "@prisma/client";

const scope = globalThis as typeof globalThis & { approvalDb?: PrismaClient };

export const db = scope.approvalDb ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") scope.approvalDb = db;
