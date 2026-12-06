"use client";

import { useRef, useState } from "react";
import { budget, formatCents, toCents } from "@/lib/schemas/travel";
import { AccountForm } from "@/components/accounts/AccountForm";
import type { FinanceDraft } from "@/lib/schemas/finance";

type Quote = Extract<FinanceDraft, { type: "PURCHASE" }>["quotes"][number];
type PurchaseItem = Extract<FinanceDraft, { type: "PURCHASE" }>["items"][number];
type ExpenseItem = Extract<FinanceDraft, { type: "EXPENSE" }>["items"][number];
type Option = { id: string; name: string };
type Source = { id: string; title: string; applicationNo: string };
type Row<T> = { key: string; value: T };

function useRows<T>(initial: T[], empty: T, max: number) {
  const [rows, setRows] = useState<Row<T>[]>(() => initial.map((value, index) => ({ key: String(index), value })));
  const counter = useRef(initial.length);
  return {
    rows,
    add: () => {
      const key = String(counter.current++);
      setRows((previous) => previous.length < max ? [...previous, { key, value: empty }] : previous);
    },
    remove: (key: string) => setRows((previous) => previous.filter((row) => row.key !== key)),
  };
}

const emptyPurchase = { name: "", spec: "", quantity: 1, unit: "件", unitPrice: "" };
const emptyQuote = { supplierName: "", quoteDate: "", quoteAmount: "", detail: "", link: "" };
const emptyExpense = { typeId: "", occurredDate: "", purpose: "", amount: "", noReceipt: false, noReceiptReason: "" };
const value = (data: FormData, name: string) => String(data.get(name) ?? "");

function Money({ name, label, initial, optional, positive, onChange }: {
  name: string; label: string; initial?: string; optional?: boolean; positive?: boolean; onChange?: (amount: string) => void;
}) {
  return <label className="account-field">{label}
    <input name={name} type="number" min={positive ? "0.01" : "0"} max="9999999999.99" step="0.01"
      inputMode="decimal" required={!optional} defaultValue={initial} onChange={onChange ? (event) => onChange(event.target.value) : undefined} />
  </label>;
}

function DateField({ name, label, initial }: { name: string; label: string; initial?: string }) {
  return <label className="account-field">{label}<input name={name} type="date" min="2000-01-01" max="2099-12-31" required defaultValue={initial} /></label>;
}

function RowTools({ label, onRemove }: { label: string; onRemove: () => void }) {
  return <div className="flex justify-between gap-3">
    <h3 className="font-medium">{label}</h3>
    <button className="text-sm text-red-800 underline" type="button" onClick={onRemove}>移除</button>
  </div>;
}

function TextArea({ name, label, initial, optional = true }: { name: string; label: string; initial?: string; optional?: boolean }) {
  return <label className="account-field">{label}<textarea name={name} defaultValue={initial} required={!optional} rows={2} maxLength={2000} /></label>;
}

export function PurchaseForm({ id, initial }: { id?: string; initial?: Extract<FinanceDraft, { type: "PURCHASE" }> }) {
  const items = useRows<PurchaseItem>(initial?.items ?? [emptyPurchase, emptyPurchase], emptyPurchase, 50);
  const quotes = useRows<Quote>(initial?.quotes ?? [emptyQuote, emptyQuote], emptyQuote, 20);
  const [choice, setChoice] = useState(initial?.chosenQuoteIndex?.toString() ?? "");

  function encode(data: FormData) {
    return {
      type: "PURCHASE", title: value(data, "title"), reason: value(data, "reason"),
      expectedArrivalDate: value(data, "expectedArrivalDate"), budget: value(data, "budget"),
      project: value(data, "project"), choiceReason: value(data, "choiceReason"),
      singleSourceReason: value(data, "singleSourceReason"), remark: value(data, "remark"),
      items: items.rows.map(({ key }) => ({ name: value(data, `item.${key}.name`), spec: value(data, `item.${key}.spec`),
        quantity: Number(value(data, `item.${key}.quantity`)), unit: value(data, `item.${key}.unit`), unitPrice: value(data, `item.${key}.price`) })),
      quotes: quotes.rows.map(({ key, value: quote }) => ({ id: quote.id, supplierName: value(data, `quote.${key}.supplierName`),
        quoteDate: value(data, `quote.${key}.date`), quoteAmount: value(data, `quote.${key}.amount`),
        detail: value(data, `quote.${key}.detail`), link: value(data, `quote.${key}.link`) })),
      chosenQuoteIndex: choice ? quotes.rows.findIndex(({ key }) => key === choice) : undefined,
    };
  }

  return <AccountForm endpoint={id ? `/api/applications/${id}` : "/api/applications"} method={id ? "PUT" : "POST"}
    label="保存采购草稿" encode={encode} resetOnSuccess={false} next={id ? undefined : "/applications"} nextWithId={!id}>
    <label className="account-field">申请标题<input name="title" required maxLength={100} defaultValue={initial?.title} /></label>
    <TextArea name="reason" label="采购原因" initial={initial?.reason} optional={false} />
    <div className="grid gap-4 sm:grid-cols-3">
      <DateField name="expectedArrivalDate" label="期望到货" initial={initial?.expectedArrivalDate} />
      <Money name="budget" label="预算上限（元）" initial={initial?.budget} />
      <label className="account-field">项目（选填）<input name="project" maxLength={100} defaultValue={initial?.project} /></label>
    </div>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">采购明细</h2>
      {items.rows.map(({ key, value: item }, index) => <div key={key} className="space-y-2 rounded-lg border p-3">
        <RowTools label={`明细 ${index + 1}`} onRemove={() => items.remove(key)} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="account-field">物品或服务<input name={`item.${key}.name`} maxLength={100} required defaultValue={item.name} /></label>
          <label className="account-field">规格<input name={`item.${key}.spec`} maxLength={100} defaultValue={item.spec} /></label>
          <label className="account-field">数量<input name={`item.${key}.quantity`} type="number" min={1} max={100000} step={1} required defaultValue={item.quantity} /></label>
          <label className="account-field">单位<input name={`item.${key}.unit`} maxLength={20} required defaultValue={item.unit} /></label>
          <Money name={`item.${key}.price`} label="预计单价（元）" initial={item.unitPrice} positive />
        </div>
      </div>)}
      <button type="button" disabled={items.rows.length >= 50} onClick={items.add} className="text-sm text-teal-800 underline">添加采购明细</button>
    </section>
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">供应商报价</h2>
      <p className="text-sm text-slate-600">保存草稿后可上传报价附件和线上截图。</p>
      {quotes.rows.map(({ key, value: quote }, index) => <div key={key} className="space-y-2 rounded-lg border p-3">
        <RowTools label={`报价 ${index + 1}`} onRemove={() => { quotes.remove(key); if (choice === key) setChoice(""); }} />
        <label className="flex items-center gap-2 text-sm"><input name="chosen" type="radio" checked={choice === key} onChange={() => setChoice(key)} />拟选供应商</label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="account-field">供应商<input name={`quote.${key}.supplierName`} maxLength={100} required defaultValue={quote.supplierName} /></label>
          <DateField name={`quote.${key}.date`} label="报价日期" initial={quote.quoteDate} />
          <Money name={`quote.${key}.amount`} label="报价金额（元）" initial={quote.quoteAmount} optional positive />
        </div>
        <TextArea name={`quote.${key}.detail`} label="报价明细或文字依据" initial={quote.detail} />
        <label className="account-field">线上购买链接（选填）<input type="url" name={`quote.${key}.link`} maxLength={255} defaultValue={quote.link} /></label>
      </div>)}
      <button type="button" disabled={quotes.rows.length >= 20} onClick={quotes.add} className="text-sm text-teal-800 underline">添加报价</button>
    </section>
    <TextArea name="choiceReason" label="选择理由（未选最低价或无法直接比价时必填）" initial={initial?.choiceReason} />
    <TextArea name="singleSourceReason" label="单一来源原因（仅一家报价时必填）" initial={initial?.singleSourceReason} />
    <TextArea name="remark" label="备注（选填）" initial={initial?.remark} />
  </AccountForm>;
}

export function ExpenseForm({ id, initial, types, sources }: {
  id?: string; initial?: Extract<FinanceDraft, { type: "EXPENSE" }>; types: Option[]; sources: Source[];
}) {
  const items = useRows<ExpenseItem>(initial?.items ?? [emptyExpense, emptyExpense, emptyExpense], emptyExpense, 50);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const total = items.rows.reduce((sum, { key, value }) => {
    const amount = budget.safeParse(amounts[key] ?? value.amount);
    return amount.success ? sum + toCents(amount.data) : sum;
  }, 0n);

  function encode(data: FormData) {
    return {
      type: "EXPENSE", title: value(data, "title"), description: value(data, "description"),
      linkedApplicationId: value(data, "linkedApplicationId"), remark: value(data, "remark"),
      items: items.rows.map(({ key, value: item }) => ({
        id: item.id, typeId: value(data, `item.${key}.typeId`), occurredDate: value(data, `item.${key}.date`),
        purpose: value(data, `item.${key}.purpose`), amount: value(data, `item.${key}.amount`),
        noReceipt: data.has(`item.${key}.noReceipt`), noReceiptReason: value(data, `item.${key}.reason`),
      })),
    };
  }

  return <AccountForm endpoint={id ? `/api/applications/${id}` : "/api/applications"} method={id ? "PUT" : "POST"}
    label="保存报销草稿" encode={encode} resetOnSuccess={false} next={id ? undefined : "/applications"} nextWithId={!id}>
    <label className="account-field">申请标题<input name="title" required maxLength={100} defaultValue={initial?.title} /></label>
    <TextArea name="description" label="报销说明" initial={initial?.description} optional={false} />
    <label className="account-field">关联本人已批准的差旅或采购（选填）
      <select name="linkedApplicationId" defaultValue={initial?.linkedApplicationId ?? ""}>
        <option value="">不关联申请</option>
        {sources.map((source) => <option key={source.id} value={source.id}>{source.title} · {source.applicationNo}</option>)}
      </select>
    </label>
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">费用明细</h2>
        <output aria-live="polite" className="rounded-lg bg-teal-50 px-3 py-2 font-semibold text-teal-900">实时合计 ¥{formatCents(total)}</output>
      </div>
      <p className="text-sm text-slate-600">保存草稿后可给每条明细上传票据，或勾选无票并填写原因。</p>
      {items.rows.map(({ key, value: item }, index) => <div key={key} className="space-y-2 rounded-lg border p-3">
        <RowTools label={`费用 ${index + 1}`} onRemove={() => items.remove(key)} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="account-field">费用类型<select name={`item.${key}.typeId`} required defaultValue={types.some(({ id }) => id === item.typeId) ? item.typeId : ""}>
            <option value="">请选择类型</option>{types.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select></label>
          <DateField name={`item.${key}.date`} label="发生日期" initial={item.occurredDate} />
          <label className="account-field">用途<input name={`item.${key}.purpose`} maxLength={255} required defaultValue={item.purpose} /></label>
          <Money name={`item.${key}.amount`} label="金额（元）" initial={item.amount} positive
            onChange={(amount) => setAmounts((previous) => ({ ...previous, [key]: amount }))} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`item.${key}.noReceipt`} defaultChecked={item.noReceipt} />无票支出</label>
        <label className="account-field">无票原因<input name={`item.${key}.reason`} maxLength={255} defaultValue={item.noReceiptReason} /></label>
      </div>)}
      <button type="button" disabled={items.rows.length >= 50} onClick={items.add} className="text-sm text-teal-800 underline">添加费用明细</button>
    </section>
    <TextArea name="remark" label="备注（选填）" initial={initial?.remark} />
  </AccountForm>;
}
