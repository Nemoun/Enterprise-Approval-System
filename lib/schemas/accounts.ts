import { z } from "zod";

export const id = z.string().refine((value) => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n);
export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,50}$/);
export const password = z.string().min(8).max(72).refine((value) => !value.includes("\0") && new TextEncoder().encode(value).length <= 72);
const name = z.string().trim().min(1).max(50);
const email = z.string().trim().max(100).toLowerCase().pipe(z.email());

export const registration = z.strictObject({ username, password, name, email, requested_department_id: id });
export const login = z.strictObject({ username, password: z.string().min(1).max(72).refine((value) => !value.includes("\0") && new TextEncoder().encode(value).length <= 72) });
export const profile = z.union([
  z.strictObject({ name, email }),
  z.strictObject({ currentPassword: login.shape.password, newPassword: password }),
]);

export const roleCodes = ["EMPLOYEE", "DEPT_MANAGER", "FINANCE", "HEAD", "ADMIN"] as const;
export const roleCode = z.enum(roleCodes);
export const userChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["confirm", "enable"]), userId: id, departmentId: id }),
  z.strictObject({ action: z.literal("disable"), userId: id }),
  z.strictObject({ action: z.enum(["grantRole", "revokeRole"]), userId: id, role: roleCode, departmentId: id.optional() }),
]);
export const department = z.strictObject({ name });
export const departmentEdit = department.extend({ id });
export const roleEdit = z.strictObject({ code: roleCode, name, description: z.string().trim().max(255) });

export const permissionCodes = ["VIEW_APPLICATION_CONTENT", "VIEW_RECEIPT", "ENTERPRISE_SCOPE_QUERY", "DEPT_STATS"] as const;
export const grant = z.strictObject({
  userId: id,
  permission: z.enum(permissionCodes),
  scope: z.string().trim().max(255),
  expiresAt: z.iso.datetime().optional(),
}).superRefine(({ permission, scope }, ctx) => {
  const [kind, value, extra] = scope.split(":");
  const valid = permission === "ENTERPRISE_SCOPE_QUERY" ? scope === "enterprise"
    : permission === "DEPT_STATS" ? kind === "department" && id.safeParse(value).success && extra === undefined
    : extra === undefined && ((kind === "application" && id.safeParse(value).success)
      || (kind === "type" && ["PURCHASE", "TRAVEL", "EXPENSE", "CUSTOM"].includes(value)));
  if (!valid) ctx.addIssue({ code: "custom", path: ["scope"], message: "授权范围无效。" });
});
export const revokeGrant = z.strictObject({ id });
