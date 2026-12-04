"use client";

import { useRef, useState } from "react";
import { AccountForm } from "@/components/accounts/AccountForm";
import { fieldLabels, fieldType } from "@/lib/schemas/templates";
import type { Field, TemplateBody } from "@/lib/schemas/templates";

type Node = TemplateBody["nodes"][number];
type Option = { id: string; name: string };
type Base = TemplateBody & { id: string; revision: number; status: string };

function useRows<T>(initial: T[], limit: number) {
  const [rows, setRows] = useState(() => initial.map((value, index) => ({ id: String(index), value })));
  const counter = useRef(initial.length);
  return {
    rows,
    add(value: T) {
      const id = String(counter.current++);
      setRows((old) => old.length < limit ? [...old, { id, value }] : old);
    },
    remove(id: string) { setRows((old) => old.filter((row) => row.id !== id)); },
    change(id: string, value: T) { setRows((old) => old.map((row) => row.id === id ? { id, value } : row)); },
    move(index: number, offset: number) {
      setRows((old) => {
        const target = index + offset;
        if (target < 0 || target >= old.length) return old;
        const next = old.slice();
        [next[index], next[target]] = [next[target], next[index]];
        return next;
      });
    },
  };
}

function RowControls({ title, onRemove, onUp, onDown }: { title: string; onRemove: () => void; onUp?: () => void; onDown?: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="flex gap-3 text-sm">
      {onUp && <button className="text-teal-800 underline" type="button" onClick={onUp}>上移</button>}
      {onDown && <button className="text-teal-800 underline" type="button" onClick={onDown}>下移</button>}
      <button className="text-red-800 underline" type="button" onClick={onRemove}>移除</button>
    </div>
  </div>;
}

const read = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const number = (data: FormData, key: string) => read(data, key) === "" ? undefined : Number(read(data, key));

export function TemplateEditor({ templateId, base, departments, users }: { templateId?: string; base?: Base; departments: Option[]; users: Option[] }) {
  const fields = useRows<Field>(base?.fields ?? [], 30);
  const nodes = useRows<Node>(base?.nodes ?? [], 20);
  function encode(data: FormData) {
    return {
      ...(base ? { baseId: base.id, revision: base.revision } : {}),
      name: read(data, "name"), description: read(data, "description"),
      departments: data.getAll("department").map(String),
      fields: fields.rows.map(({ id, value }) => ({
        key: read(data, `field.${id}.key`), label: read(data, `field.${id}.label`), type: value.type,
        required: data.has(`field.${id}.required`),
        options: value.type === "radio" ? read(data, `field.${id}.options`).split(/\r?\n/).map((option) => option.trim()).filter(Boolean) : undefined,
        validation: value.type === "text" || value.type === "textarea" ? { maxLength: number(data, `field.${id}.length`) }
          : value.type === "number" || value.type === "amount" ? { min: number(data, `field.${id}.min`), max: number(data, `field.${id}.max`) }
            : undefined,
      })),
      nodes: nodes.rows.map(({ id, value }) => ({
        name: read(data, `node.${id}.name`),
        rule: value.rule.type === "USER" ? { type: "USER", userId: read(data, `node.${id}.userId`) } : { type: "DEPT_MANAGER" },
      })),
    };
  }
  return <AccountForm endpoint={templateId ? `/api/templates/${templateId}` : "/api/templates"} method={templateId ? "PUT" : "POST"}
    label={base?.status === "PUBLISHED" ? "保存为新版本草稿" : "保存模板草稿"}
    encode={encode} resetOnSuccess={false} next={templateId ? undefined : "/admin/templates"} nextWithId={!templateId}>
    <label className="account-field">模板名称<input name="name" required maxLength={100} defaultValue={base?.name} /></label>
    <label className="account-field">模板说明<textarea name="description" maxLength={255} rows={2} defaultValue={base?.description} /></label>
    <fieldset className="space-y-2 rounded-lg border p-3">
      <legend className="px-1 font-medium">适用部门（留空为全部部门）</legend>
      <div className="flex flex-wrap gap-3">{departments.map((item) => <label key={item.id} className="flex items-center gap-2">
        <input name="department" type="checkbox" value={item.id} defaultChecked={base?.departments.includes(item.id)} />{item.name}
      </label>)}</div>
    </fieldset>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">表单字段</h2>
      {fields.rows.map(({ id, value }, i) => <article key={id} className="space-y-3 rounded-lg border p-3">
        <RowControls title={`字段 ${i + 1}`} onRemove={() => fields.remove(id)}
          onUp={i > 0 ? () => fields.move(i, -1) : undefined} onDown={i + 1 < fields.rows.length ? () => fields.move(i, 1) : undefined} />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="account-field">字段标识<input name={`field.${id}.key`} required pattern="[a-z][a-z0-9_]{0,39}" defaultValue={value.key} placeholder="leave_reason" /></label>
          <label className="account-field">显示名称<input name={`field.${id}.label`} required maxLength={100} defaultValue={value.label} /></label>
          <label className="account-field">字段类型<select value={value.type}
            onChange={(event) => fields.change(id, { ...value, type: fieldType.parse(event.target.value) })}>
            {fieldType.options.map((type) => <option value={type} key={type}>{fieldLabels[type]}</option>)}
          </select></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input name={`field.${id}.required`} type="checkbox" defaultChecked={value.required} />提交时必填</label>
        {value.type === "radio" && <label className="account-field">选项（每行一项，至少两项）
          <textarea name={`field.${id}.options`} rows={3} required defaultValue={value.options?.join("\n")} />
        </label>}
        {(value.type === "text" || value.type === "textarea") && <label className="account-field">最大字数（选填）
          <input name={`field.${id}.length`} type="number" min={1} max={4000} step={1} defaultValue={value.validation?.maxLength} />
        </label>}
        {(value.type === "number" || value.type === "amount") && <div key={value.type} className="grid gap-3 sm:grid-cols-2">
          <label className="account-field">最小值（选填）<input name={`field.${id}.min`} type="number" step={value.type === "amount" ? "0.01" : "any"} min={value.type === "amount" ? 0 : undefined} defaultValue={value.validation?.min} /></label>
          <label className="account-field">最大值（选填）<input name={`field.${id}.max`} type="number" step={value.type === "amount" ? "0.01" : "any"} min={value.type === "amount" ? 0 : undefined} defaultValue={value.validation?.max} /></label>
        </div>}
      </article>)}
      <button className="text-sm text-teal-800 underline" type="button" disabled={fields.rows.length >= 30}
        onClick={() => fields.add({ key: "", label: "", type: "text", required: false })}>添加字段</button>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">顺序审批节点</h2>
      <p className="text-sm text-slate-600">至少两级，按列表顺序办理。每级由一位审批人处理，模板采用线性流程。</p>
      {nodes.rows.map(({ id, value }, i) => <article key={id} className="space-y-3 rounded-lg border p-3">
        <RowControls title={`节点 ${i + 1}`} onRemove={() => nodes.remove(id)}
          onUp={i > 0 ? () => nodes.move(i, -1) : undefined} onDown={i + 1 < nodes.rows.length ? () => nodes.move(i, 1) : undefined} />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="account-field">节点名称<input name={`node.${id}.name`} required maxLength={100} defaultValue={value.name} /></label>
          <label className="account-field">审批人规则<select value={value.rule.type} onChange={(event) => nodes.change(id, {
            ...value, rule: event.target.value === "USER" ? { type: "USER", userId: "" } : { type: "DEPT_MANAGER" },
          })}><option value="DEPT_MANAGER">申请人部门负责人</option><option value="USER">指定用户</option></select></label>
          {value.rule.type === "USER" && <label className="account-field">指定用户<select name={`node.${id}.userId`} required defaultValue={value.rule.userId}>
            <option value="">请选择用户</option>
            {users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select></label>}
        </div>
      </article>)}
      <button className="text-sm text-teal-800 underline" type="button" disabled={nodes.rows.length >= 20}
        onClick={() => nodes.add({ name: "", rule: { type: "DEPT_MANAGER" } })}>添加审批节点</button>
    </section>
  </AccountForm>;
}
