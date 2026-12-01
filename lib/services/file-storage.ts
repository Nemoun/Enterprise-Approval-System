import "server-only";
import { mkdir, unlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import type { Prisma } from "@prisma/client";
import { HttpError } from "@/lib/http";

export const maxFileSize = 10 * 1024 * 1024;
export const maxApplicationBytes = 100 * 1024 * 1024;
export const maxFiles = 20;

function uploadRoot() {
  return resolve(process.env.UPLOAD_DIR || "uploads");
}

export async function prepareStorage() {
  await mkdir(uploadRoot(), { recursive: true });
}

export function diskPath(storedPath: string) {
  if (!/^[a-f0-9]{48}$/.test(storedPath)) throw new HttpError(404, "FILE_MISSING", "附件不可用。");
  return join(uploadRoot(), storedPath);
}

export function detectMime(bytes: Uint8Array) {
  if (bytes.length >= 8 && Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (Buffer.from(bytes.subarray(0, 5)).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

export async function unlinkStored(paths: string[]) {
  for (const path of paths) {
    try {
      await unlink(diskPath(path));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.error("Unable to clean up unreferenced attachment.");
    }
  }
}

export async function collectOrphans(tx: Prisma.TransactionClient, fileIds: bigint[]) {
  if (!fileIds.length) return [];
  const paths: string[] = [];
  const candidates = await tx.storedFile.findMany({
    where: { id: { in: fileIds }, links: { none: {} } }, select: { id: true, storedPath: true },
  });
  for (const candidate of candidates) {
    const deleted = await tx.storedFile.deleteMany({ where: { id: candidate.id, links: { none: {} } } });
    if (deleted.count) paths.push(candidate.storedPath);
  }
  return paths;
}
