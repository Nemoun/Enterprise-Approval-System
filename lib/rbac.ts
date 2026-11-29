import type { z } from "zod";
import type { roleCode } from "@/lib/schemas/accounts";

type RoleCode = z.infer<typeof roleCode>;
type Grant = { permissionCode: string; scope: string; expiresAt: Date | null; revokedAt: Date | null };
type Actor = { status: string; roles: { code: string; departmentId: string | null }[]; grants: Grant[] };

export function hasRole(actor: Actor, code: RoleCode, departmentId: string | null = null) {
  return actor.status === "ACTIVE" && actor.roles.some((role) => role.code === code && role.departmentId === departmentId);
}

export function hasDataGrant(actor: Actor, permission: string, scopes: readonly string[], now = new Date()) {
  return actor.status === "ACTIVE" && actor.grants.some((grant) =>
    grant.permissionCode === permission && scopes.includes(grant.scope) && !grant.revokedAt
    && (!grant.expiresAt || grant.expiresAt > now),
  );
}
