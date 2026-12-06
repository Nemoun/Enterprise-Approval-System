import type { CapacitorConfig } from "@capacitor/cli";

const url = process.env.MOBILE_SERVER_URL ? new URL(process.env.MOBILE_SERVER_URL) : undefined;
if (url && (!["https:", "http:"].includes(url.protocol) || url.username || url.password
  || url.pathname !== "/" || url.search || url.hash || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
  throw new Error("MOBILE_SERVER_URL must be the browser-facing HTTP(S) origin of the deployed app.");
}

const config: CapacitorConfig = {
  appId: "com.enterprise.approval",
  appName: "企业审批系统",
  webDir: "mobile",
  server: url ? { url: url.origin, cleartext: url.protocol === "http:" } : undefined,
};

export default config;
