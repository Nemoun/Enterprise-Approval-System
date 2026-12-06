"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";

export function UploadForm({ applicationId, itemId, quoteId, fieldKey }: { applicationId: string; itemId?: string; quoteId?: string; fieldKey?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [nativeCamera, setNativeCamera] = useState(false);
  const [photo, setPhoto] = useState<File>();
  useEffect(() => setNativeCamera(Capacitor.getPlatform() === "android"), []);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = photo ?? data.get("file");
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      setMessage({ error: true, text: "请选择大小不超过 10 MB 的文件。" });
      return;
    }
    data.set("file", file);
    setPending(true);
    setMessage(undefined);
    try {
      const response = await fetch("/api/files", { method: "POST", body: data });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        setMessage({ error: true, text: result?.error?.message ?? "上传失败。" });
        return;
      }
      form.reset();
      setPhoto(undefined);
      setMessage({ error: false, text: "上传成功。" });
      router.refresh();
    } catch {
      setMessage({ error: true, text: "连接中断，请重试。" });
    } finally {
      setPending(false);
    }
  }

  async function capture() {
    setPending(true);
    setMessage(undefined);
    try {
      const result = await Camera.getPhoto({ source: CameraSource.Camera, resultType: CameraResultType.Uri, quality: 75 });
      if (!result.webPath) throw new Error("Missing camera result");
      const response = await fetch(result.webPath);
      if (!response.ok) throw new Error("Unreadable camera result");
      const blob = await response.blob();
      setPhoto(new File([blob], `receipt-${Date.now()}.jpg`, { type: "image/jpeg" }));
    } catch {
      setMessage({ error: true, text: "拍摄未完成，可重新拍摄或选择现有文件。" });
    } finally { setPending(false); }
  }

  return <form className="space-y-2" onSubmit={submit}>
    <fieldset className="flex flex-wrap items-end gap-2" disabled={pending}>
      <input type="hidden" name="applicationId" value={applicationId} />
      {quoteId ? <>
        <input type="hidden" name="quoteId" value={quoteId} />
        <label className="account-field">用途<select name="usage">
          <option value="QUOTE_ATTACHMENT">报价附件</option><option value="QUOTE_SCREENSHOT">线上采购截图</option>
        </select></label>
      </> : <input type="hidden" name="usage" value={fieldKey ? "CUSTOM_FIELD" : itemId ? "EXPENSE_ITEM" : "GENERAL_ATTACHMENT"} />}
      {fieldKey && <input type="hidden" name="fieldKey" value={fieldKey} />}
      {itemId && <>
        <input type="hidden" name="itemId" value={itemId} />
        <label className="account-field">票据号码（选填）<input name="receiptNo" maxLength={50} /></label>
      </>}
      <label className="account-field">{itemId ? "票据文件" : "附件文件"}<input required={!photo} type="file" name="file" accept="image/jpeg,image/png,application/pdf" onChange={() => setPhoto(undefined)} /></label>
      {itemId && nativeCamera && <button type="button" className="account-button" onClick={capture}>拍摄票据</button>}
      <button type="submit" className="account-button">{pending ? "上传中…" : "上传"}</button>
    </fieldset>
    {photo && <p className="text-sm">已选照片：{photo.name} <button type="button" onClick={() => setPhoto(undefined)} className="text-teal-800 underline">清除</button></p>}
    {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-red-800" : "text-sm text-teal-800"}>{message.text}</p>}
  </form>;
}
