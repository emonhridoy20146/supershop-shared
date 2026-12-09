/**
 * Zod-free constants of `schemas/workflow.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/workflow.ts` re-exports them.
 */
import type { Permission } from "../permissions";
import type {
  ApprovalConditions,
  ApprovalFacts,
  ApprovalRequestStatus,
  ApprovalStepAction,
  DocRefType,
  TaskPriority,
  TaskRecurrence,
  TaskSource,
  TaskStatus,
  WorkflowDocType,
} from "../schemas/workflow";

/** WFL-01: the documents an approval rule can govern. */
export const WORKFLOW_DOC_TYPES = [
  "purchase_order",
  "stock_adjustment",
  "requisition",
  "payment_batch",
] as const;

export const WORKFLOW_DOC_TYPE_LABELS: Readonly<Record<WorkflowDocType, string>> = {
  purchase_order: "Purchase order",
  stock_adjustment: "Stock adjustment",
  requisition: "Purchase requisition",
  payment_batch: "Supplier payment batch",
};

/** WFL-02: at most this many levels in one rule. */
export const MAX_APPROVAL_LEVELS = 5;

export const APPROVAL_REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;

export const APPROVAL_REQUEST_STATUS_LABELS: Readonly<Record<ApprovalRequestStatus, string>> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** WFL-03/04: what one step records (append-only). */
export const APPROVAL_STEP_ACTIONS = ["approve", "reject", "escalate"] as const;

/** WFL-05 */
export const TASK_STATUSES = ["open", "in_progress", "done", "cancelled"] as const;

export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  cancelled: "Cancelled",
};

export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;

/** WFL-01: the permission that approves each document (the inbox checks it too). */
export const WORKFLOW_DOC_PERMISSIONS: Readonly<Record<WorkflowDocType, Permission>> = {
  purchase_order: "po.approve",
  stock_adjustment: "stock.adjust.approve",
  requisition: "requisition.approve",
  payment_batch: "payment_batch.approve",
};

export const APPROVAL_STEP_ACTION_LABELS: Readonly<Record<ApprovalStepAction, string>> = {
  approve: "Approved",
  reject: "Rejected",
  escalate: "Escalated",
};

/** WFL-01: true when every condition the rule sets holds for the document. */
export function approvalConditionsHold(
  conditions: ApprovalConditions,
  facts: ApprovalFacts,
): boolean {
  if (conditions.minAmountPaisa !== null && facts.amountPaisa < conditions.minAmountPaisa)
    return false;
  if (conditions.maxAmountPaisa !== null && facts.amountPaisa > conditions.maxAmountPaisa)
    return false;
  if (conditions.branchIds.length > 0 && !conditions.branchIds.includes(facts.branchId))
    return false;
  if (conditions.minVarianceBp !== null) {
    if (facts.varianceBp === null || facts.varianceBp === undefined) return false;
    if (facts.varianceBp < conditions.minVarianceBp) return false;
  }
  if (conditions.maxMarginBp !== null) {
    if (facts.marginBp === null || facts.marginBp === undefined) return false;
    if (facts.marginBp > conditions.maxMarginBp) return false;
  }
  return true;
}

/** The rule that governs a document: highest priority first, then the oldest. */
export function pickApprovalRule<
  R extends {
    readonly priority: number;
    readonly createdAt: string;
    readonly isActive: boolean;
    readonly conditions: ApprovalConditions;
  },
>(rules: readonly R[], facts: ApprovalFacts): R | null {
  const ordered = [...rules]
    .filter((rule) => rule.isActive)
    .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));
  return ordered.find((rule) => approvalConditionsHold(rule.conditions, facts)) ?? null;
}

// Segregation of duties --------------------------------------------------------------------------

/** WFL-04: permission pairs one person should not hold together (flagged, not blocked). */
export const SOD_CONFLICTS: readonly {
  readonly a: Permission;
  readonly b: Permission;
  readonly reason: string;
}[] = [
  { a: "po.create", b: "grn.post", reason: "Orders goods and confirms their receipt" },
  { a: "grn.post", b: "supplier_payment.create", reason: "Confirms receipt and pays for it" },
  {
    a: "supplier.manage",
    b: "supplier_payment.create",
    reason: "Edits supplier bank details and pays suppliers",
  },
  {
    a: "payment_batch.manage",
    b: "payment_batch.approve",
    reason: "Prepares and approves supplier payment batches",
  },
  {
    a: "stock.adjust",
    b: "stock.adjust.approve",
    reason: "Adjusts stock and approves the adjustment",
  },
  { a: "stock.count", b: "stock.count.post", reason: "Counts stock and posts the count" },
  {
    a: "requisition.create",
    b: "requisition.approve",
    reason: "Requests purchases and approves the request",
  },
  { a: "payroll.run", b: "payroll.approve", reason: "Prepares and approves payroll" },
  { a: "salary.manage", b: "payroll.approve", reason: "Sets salaries and approves payroll" },
  {
    a: "credit.collect",
    b: "credit.write_off",
    reason: "Collects customer dues and writes them off",
  },
  { a: "cash_account.manage", b: "bank_rec.manage", reason: "Moves money and reconciles the bank" },
  {
    a: "journal.create",
    b: "period_lock.update",
    reason: "Posts journals and reopens closed periods",
  },
  { a: "user.create", b: "role.manage", reason: "Creates users and decides what they may do" },
  {
    a: "approval_rule.manage",
    b: "po.approve",
    reason: "Writes the approval rules and approves under them",
  },
];

/** WFL-04: the conflicting pairs in a set of permissions. */
export function sodConflicts(
  granted: Iterable<string>,
): { readonly a: Permission; readonly b: Permission; readonly reason: string }[] {
  const held = new Set(granted);
  return SOD_CONFLICTS.filter((pair) => held.has(pair.a) && held.has(pair.b));
}

// Documents (WFL-06) ------------------------------------------------------------------------------

/**
 * WFL-06: the documents that carry comments, mentions, attachments and an activity feed. Each
 * names the permission that reads it; the API checks the caller's branches too.
 */
export const DOC_REF_TYPES = [
  "purchase_order",
  "goods_receipt",
  "purchase_return",
  "requisition",
  "rfq",
  "supplier_claim",
  "debit_note",
  "adjustment",
  "transfer",
  "stock_count",
  "destruction",
  "repack",
  "production_order",
  "pick_list",
  "shipment",
  "sale",
  "sale_return",
  "online_order",
  "quote",
  "sales_order",
  "challan",
  "supplier_payment",
  "payment_batch",
  "expense",
  "journal_entry",
  "consignment_settlement",
  "payroll_run",
  "customer",
  "supplier",
  "product",
  "task",
  "shelf_capture",
] as const;

export const DOC_REF_TYPE_LABELS: Readonly<Record<DocRefType, string>> = {
  purchase_order: "Purchase order",
  goods_receipt: "Goods receipt",
  purchase_return: "Purchase return",
  requisition: "Purchase requisition",
  rfq: "Request for quotation",
  supplier_claim: "Supplier claim",
  debit_note: "Debit note",
  adjustment: "Stock adjustment",
  transfer: "Transfer",
  stock_count: "Stock count",
  destruction: "Destruction record",
  repack: "Repack",
  production_order: "Production order",
  pick_list: "Pick list",
  shipment: "Shipment",
  sale: "Sale",
  sale_return: "Sale return",
  online_order: "Online order",
  quote: "Quotation",
  sales_order: "B2B sales order",
  challan: "Delivery challan",
  supplier_payment: "Supplier payment",
  payment_batch: "Supplier payment batch",
  expense: "Expense",
  journal_entry: "Journal entry",
  consignment_settlement: "Consignment settlement",
  payroll_run: "Payroll run",
  customer: "Customer",
  supplier: "Supplier",
  product: "Product",
  task: "Task",
  shelf_capture: "Shelf camera capture",
};

/** The permission that reads each document (and so its comments and activity). */
export const DOC_REF_VIEW_PERMISSIONS: Readonly<Record<DocRefType, Permission>> = {
  purchase_order: "po.view",
  goods_receipt: "grn.view",
  purchase_return: "purchase_return.view",
  requisition: "po.view",
  rfq: "po.view",
  supplier_claim: "supplier.view",
  debit_note: "supplier.view",
  adjustment: "stock.view",
  transfer: "transfer.view",
  stock_count: "stock.view",
  destruction: "stock.view",
  repack: "stock.view",
  production_order: "production.view",
  pick_list: "order.view",
  shipment: "warehouse.view",
  sale: "sale.view",
  sale_return: "sale.view",
  online_order: "order.view",
  quote: "business_customer.view",
  sales_order: "business_customer.view",
  challan: "business_customer.view",
  supplier_payment: "supplier_payment.view",
  payment_batch: "supplier_payment.view",
  expense: "expense.view",
  journal_entry: "account.view",
  consignment_settlement: "supplier.view",
  payroll_run: "payroll.view",
  customer: "customer.view",
  supplier: "supplier.view",
  product: "product.view",
  task: "task.view",
  shelf_capture: "shelf_camera.view",
};

export const MAX_COMMENT_MENTIONS = 20;

export const MAX_COMMENT_FILES = 5;

export const DOCUMENT_ACTIVITY_KINDS = ["audit", "comment", "approval"] as const;

// Tasks and checklists (WFL-05) ----------------------------------------------------------------

export const TASK_PRIORITY_LABELS: Readonly<Record<TaskPriority, string>> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

/** Where a task came from. */
export const TASK_SOURCES = [
  "manual",
  "template",
  "price_change",
  "expiry_pull",
  "shelf_camera",
] as const;

export const TASK_SOURCE_LABELS: Readonly<Record<TaskSource, string>> = {
  manual: "Created by hand",
  template: "Recurring checklist",
  price_change: "Price-change execution",
  expiry_pull: "Expiry pull",
  shelf_camera: "Shelf camera findings",
};

export const TASK_RECURRENCES = ["daily", "weekly", "monthly"] as const;

export const MAX_CHECKLIST_ITEMS = 100;

export const TASK_ACTIONS = ["start", "complete", "reopen", "cancel"] as const;

/** WFL-05: is a template due on this date (YYYY-MM-DD, Asia/Dhaka)? */
export function templateDueOn(
  template: {
    readonly recurrence: TaskRecurrence;
    readonly weekday: number | null;
    readonly monthDay: number | null;
  },
  day: string,
): boolean {
  if (template.recurrence === "daily") return true;
  const [y, m, d] = day.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  if (template.recurrence === "weekly") {
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === template.weekday;
  }
  return d === template.monthDay;
}
