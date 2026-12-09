/**
 * Workflow (WFL-01…06, phase 7): the stored values of the approval and task tables. Rule, request
 * and inbox schemas are added by task 7.3 (D-164), tasks and comments by 7.4.
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import type { Permission } from "../permissions";
import {
  basisPointsSchema,
  booleanQuerySchema,
  businessDateSchema,
  idSchema,
  ifUnmodifiedSinceSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  nonNegativePaisaSchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import type { BranchRefDto, UserRefDto } from "./purchasing";

/** WFL-01: the documents an approval rule can govern. */
export const WORKFLOW_DOC_TYPES = [
  "purchase_order",
  "stock_adjustment",
  "requisition",
  "payment_batch",
] as const;
export type WorkflowDocType = (typeof WORKFLOW_DOC_TYPES)[number];
export const WORKFLOW_DOC_TYPE_LABELS: Readonly<Record<WorkflowDocType, string>> = {
  purchase_order: "Purchase order",
  stock_adjustment: "Stock adjustment",
  requisition: "Purchase requisition",
  payment_batch: "Supplier payment batch",
};

/** WFL-02: at most this many levels in one rule. */
export const MAX_APPROVAL_LEVELS = 5;

export const APPROVAL_REQUEST_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type ApprovalRequestStatus = (typeof APPROVAL_REQUEST_STATUSES)[number];
export const APPROVAL_REQUEST_STATUS_LABELS: Readonly<Record<ApprovalRequestStatus, string>> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

/** WFL-03/04: what one step records (append-only). */
export const APPROVAL_STEP_ACTIONS = ["approve", "reject", "escalate"] as const;
export type ApprovalStepAction = (typeof APPROVAL_STEP_ACTIONS)[number];

/** WFL-05 */
export const TASK_STATUSES = ["open", "in_progress", "done", "cancelled"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  open: "Open",
  in_progress: "In progress",
  done: "Done",
  cancelled: "Cancelled",
};
export const TASK_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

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

// Rules ------------------------------------------------------------------------------------------

/**
 * WFL-01: when a rule applies. Every condition given must hold (amounts in paisa, inclusive).
 * - `minVarianceBp`: stock adjustments whose quantity change is at least this share of the stock
 *   held before (basis points).
 * - `maxMarginBp`: purchase orders with a line whose margin at the current selling price is at or
 *   below this (basis points; a line selling below cost has a negative margin and always matches).
 */
export const approvalConditionsSchema = z
  .strictObject({
    minAmountPaisa: nonNegativePaisaSchema.nullable().default(null),
    maxAmountPaisa: nonNegativePaisaSchema.nullable().default(null),
    branchIds: z.array(idSchema).max(200).default([]),
    minVarianceBp: basisPointsSchema.nullable().default(null),
    maxMarginBp: basisPointsSchema.nullable().default(null),
  })
  .refine(
    (c) =>
      c.minAmountPaisa === null ||
      c.maxAmountPaisa === null ||
      c.minAmountPaisa <= c.maxAmountPaisa,
    { error: "The lowest amount is above the highest", path: ["maxAmountPaisa"] },
  );
export type ApprovalConditions = z.output<typeof approvalConditionsSchema>;

/**
 * WFL-01/02: one level of approval; any one eligible person approves the level: a holder of one of
 * the roles (staff roles, by id) who works at the document's branch, or one of the people named.
 */
export const approvalLevelSchema = z
  .strictObject({
    name: textSchema(80),
    approverRoleIds: z.array(idSchema).max(20).default([]),
    approverUserIds: z.array(idSchema).max(50).default([]),
    /** WFL-02: after this many hours without a decision, the level also opens to `escalateToRoleIds`. */
    escalateAfterHours: z.int().min(1).max(720).nullable().default(null),
    escalateToRoleIds: z.array(idSchema).max(20).default([]),
  })
  .refine((level) => level.approverRoleIds.length + level.approverUserIds.length > 0, {
    error: "Name at least one role or person who approves this level",
    path: ["approverRoleIds"],
  })
  .refine(
    (level) => (level.escalateAfterHours === null) === (level.escalateToRoleIds.length === 0),
    {
      error: "Escalation needs both the hours and the roles it goes to",
      path: ["escalateToRoleIds"],
    },
  );
export type ApprovalLevel = z.output<typeof approvalLevelSchema>;

export const approvalRuleBodySchema = z.strictObject({
  name: textSchema(120),
  docType: z.enum(WORKFLOW_DOC_TYPES),
  /** Higher first; the first active rule whose conditions hold decides. */
  priority: z.int().min(0).max(1000).default(100),
  conditions: approvalConditionsSchema.default({
    minAmountPaisa: null,
    maxAmountPaisa: null,
    branchIds: [],
    minVarianceBp: null,
    maxMarginBp: null,
  }),
  levels: z.array(approvalLevelSchema).min(1).max(MAX_APPROVAL_LEVELS),
  isActive: z.boolean().default(true),
});
export const createApprovalRuleBodySchema = approvalRuleBodySchema.extend({ id: idSchema });
export const updateApprovalRuleBodySchema = approvalRuleBodySchema;
export type CreateApprovalRuleBody = z.input<typeof createApprovalRuleBodySchema>;

export const approvalRuleListQuerySchema = listQuerySchema({
  sort: ["priority", "name", "createdAt"],
  defaultSort: "-priority",
  filters: {
    docType: z.enum(WORKFLOW_DOC_TYPES).optional(),
    active: z.enum(["active", "inactive", "all"]).default("all"),
  },
});

export interface ApprovalRuleDto {
  readonly id: string;
  readonly name: string;
  readonly docType: WorkflowDocType;
  readonly priority: number;
  readonly conditions: ApprovalConditions;
  readonly levels: readonly ApprovalLevel[];
  readonly isActive: boolean;
  readonly createdBy: UserRefDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** The facts a document gives the rule engine. */
export interface ApprovalFacts {
  readonly branchId: string;
  readonly amountPaisa: number;
  readonly varianceBp?: number | null;
  readonly marginBp?: number | null;
}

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

export interface SodConflictDto {
  readonly user: UserRefDto & { readonly username: string };
  readonly roles: readonly string[];
  readonly conflicts: readonly {
    readonly a: Permission;
    readonly b: Permission;
    readonly reason: string;
  }[];
}

// Requests and the inbox -------------------------------------------------------------------------

export const approvalRequestListQuerySchema = listQuerySchema({
  sort: ["requestedAt", "amountPaisa"],
  defaultSort: "-requestedAt",
  filters: {
    status: z.enum(APPROVAL_REQUEST_STATUSES).optional(),
    docType: z.enum(WORKFLOW_DOC_TYPES).optional(),
    branchId: idSchema.optional(),
    refId: idSchema.optional(),
    /** Only what waits for the caller now (their level, not already decided by them). */
    mine: booleanQuerySchema.optional(),
  },
});

export const approvalDecisionBodySchema = z.strictObject({
  comment: nullableTextSchema(500).default(null),
  /** Purchase orders: confirm the minimum-order and pack-size warnings (as on the PO's own approve). */
  acknowledgeWarnings: z.boolean().default(false),
});
export const approvalRejectBodySchema = z.strictObject({ comment: textSchema(500) });

export interface ApprovalStepDto {
  readonly level: number;
  readonly action: ApprovalStepAction;
  readonly by: UserRefDto | null;
  /** Set when a delegate decided for this person. */
  readonly onBehalfOf: UserRefDto | null;
  readonly comment: string | null;
  readonly at: string;
}

export interface ApprovalRequestLevelDto extends ApprovalLevel {
  readonly level: number;
  readonly state: "approved" | "current" | "waiting" | "rejected";
  readonly escalated: boolean;
}

export interface ApprovalRequestDto {
  readonly id: string;
  readonly docType: WorkflowDocType;
  readonly refId: string;
  /** The document number or a short description. */
  readonly summary: string;
  readonly branch: BranchRefDto;
  readonly amountPaisa: number;
  readonly status: ApprovalRequestStatus;
  readonly rule: { readonly id: string; readonly name: string };
  readonly currentLevel: number | null;
  readonly levels: readonly ApprovalRequestLevelDto[];
  readonly steps: readonly ApprovalStepDto[];
  readonly requestedBy: UserRefDto;
  readonly requestedAt: string;
  readonly decidedAt: string | null;
  /** True when the caller can approve or reject the current level now. */
  readonly canDecide: boolean;
}

// Delegation -------------------------------------------------------------------------------------

export const createDelegationBodySchema = z
  .strictObject({
    id: idSchema,
    /** Left out: the caller's own approvals. Someone else's needs `approval_rule.manage`. */
    fromUserId: idSchema.nullable().default(null),
    toUserId: idSchema,
    fromDate: businessDateSchema,
    toDate: businessDateSchema,
    /** Empty: every document type. */
    docTypes: z.array(z.enum(WORKFLOW_DOC_TYPES)).max(WORKFLOW_DOC_TYPES.length).default([]),
    reason: nullableTextSchema(300).default(null),
  })
  .refine((body) => body.fromDate <= body.toDate, {
    error: "The last day is before the first",
    path: ["toDate"],
  });
export type CreateDelegationBody = z.input<typeof createDelegationBodySchema>;

export const delegationListQuerySchema = listQuerySchema({
  sort: ["fromDate", "createdAt"],
  defaultSort: "-fromDate",
  filters: {
    /** `mine`: given by or to the caller; `all` needs `approval_rule.manage`. */
    scope: z.enum(["mine", "all"]).default("mine"),
    active: booleanQuerySchema.optional(),
  },
});

export interface DelegationDto {
  readonly id: string;
  readonly from: UserRefDto;
  readonly to: UserRefDto;
  readonly fromDate: string;
  readonly toDate: string;
  readonly docTypes: readonly WorkflowDocType[];
  readonly reason: string | null;
  readonly createdBy: UserRefDto;
  readonly createdAt: string;
  readonly cancelledAt: string | null;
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
export type DocRefType = (typeof DOC_REF_TYPES)[number];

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

export const documentRefSchema = z.strictObject({
  refType: z.enum(DOC_REF_TYPES),
  refId: idSchema,
});

export const MAX_COMMENT_MENTIONS = 20;
export const MAX_COMMENT_FILES = 5;

export const createCommentBodySchema = z.strictObject({
  id: idSchema,
  refType: z.enum(DOC_REF_TYPES),
  refId: idSchema,
  body: textSchema(4000),
  /** WFL-06: people told about the comment (they must be able to read the document). */
  mentionUserIds: z.array(idSchema).max(MAX_COMMENT_MENTIONS).default([]),
  /** `document_attachment` uploads. */
  fileIds: z.array(idSchema).max(MAX_COMMENT_FILES).default([]),
});
export type CreateCommentBody = z.input<typeof createCommentBodySchema>;

export const commentListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "createdAt",
  filters: { refType: z.enum(DOC_REF_TYPES), refId: idSchema },
});

export interface CommentDto {
  readonly id: string;
  readonly refType: DocRefType;
  readonly refId: string;
  /** Null once removed by its author (the comment stays as "removed"). */
  readonly body: string | null;
  readonly author: UserRefDto;
  readonly mentions: readonly UserRefDto[];
  readonly files: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly url: string;
  }[];
  readonly createdAt: string;
  readonly removedAt: string | null;
}

export const DOCUMENT_ACTIVITY_KINDS = ["audit", "comment", "approval"] as const;
export type DocumentActivityKind = (typeof DOCUMENT_ACTIVITY_KINDS)[number];

/** WFL-06: one entry of a document's activity feed, newest first. */
export interface DocumentActivityDto {
  readonly kind: DocumentActivityKind;
  readonly at: string;
  readonly by: UserRefDto | null;
  /** Audit: the action key (`AUDIT_ACTIONS`); approval: the step action. */
  readonly action: string | null;
  readonly text: string | null;
  readonly commentId: string | null;
}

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
export type TaskSource = (typeof TASK_SOURCES)[number];
export const TASK_SOURCE_LABELS: Readonly<Record<TaskSource, string>> = {
  manual: "Created by hand",
  template: "Recurring checklist",
  price_change: "Price-change execution",
  expiry_pull: "Expiry pull",
  shelf_camera: "Shelf camera findings",
};

export const TASK_RECURRENCES = ["daily", "weekly", "monthly"] as const;
export type TaskRecurrence = (typeof TASK_RECURRENCES)[number];

export const MAX_CHECKLIST_ITEMS = 100;

export const checklistItemInputSchema = z.strictObject({
  label: textSchema(200),
  /** A task is done only when every required item is ticked. */
  required: z.boolean().default(true),
});

export interface ChecklistItemDto {
  readonly id: string;
  readonly label: string;
  readonly required: boolean;
  readonly done: boolean;
  readonly doneBy: UserRefDto | null;
  readonly doneAt: string | null;
  readonly note: string | null;
}

const assigneeShape = {
  /** One person, or everyone with the role at the branch (first to start takes it). */
  assignedToUserId: idSchema.nullable().default(null),
  assignedToRoleId: idSchema.nullable().default(null),
};

export const createTaskBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    title: textSchema(160),
    description: nullableTextSchema(2000).default(null),
    priority: z.enum(TASK_PRIORITIES).default("normal"),
    dueAt: instantSchema.nullable().default(null),
    checklist: z.array(checklistItemInputSchema).max(MAX_CHECKLIST_ITEMS).default([]),
    /** Optional link to the document the task is about. */
    refType: z.enum(DOC_REF_TYPES).nullable().default(null),
    refId: idSchema.nullable().default(null),
    ...assigneeShape,
  })
  .refine((body) => (body.refType === null) === (body.refId === null), {
    error: "Give both the document type and the document",
    path: ["refId"],
  })
  .refine((body) => !(body.assignedToUserId && body.assignedToRoleId), {
    error: "Assign to a person or a role, not both",
    path: ["assignedToRoleId"],
  });
export type CreateTaskBody = z.input<typeof createTaskBodySchema>;

export const updateTaskBodySchema = z
  .strictObject({
    title: textSchema(160).optional(),
    description: nullableTextSchema(2000).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueAt: instantSchema.nullable().optional(),
    assignedToUserId: idSchema.nullable().optional(),
    assignedToRoleId: idSchema.nullable().optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine((body) => !(body.assignedToUserId && body.assignedToRoleId), {
    error: "Assign to a person or a role, not both",
    path: ["assignedToRoleId"],
  });

export const checkTaskItemBodySchema = z.strictObject({
  done: z.boolean(),
  note: nullableTextSchema(300).default(null),
});

export const TASK_ACTIONS = ["start", "complete", "reopen", "cancel"] as const;
export const taskActionBodySchema = z.strictObject({
  action: z.enum(TASK_ACTIONS),
  note: nullableTextSchema(500).default(null),
});

export const taskListQuerySchema = listQuerySchema({
  sort: ["dueAt", "createdAt", "priority"],
  defaultSort: "dueAt",
  filters: {
    branchId: idSchema.optional(),
    status: z.enum(TASK_STATUSES).optional(),
    source: z.enum(TASK_SOURCES).optional(),
    /** Tasks given to the caller or to one of their roles at their branches. */
    mine: booleanQuerySchema.optional(),
    overdue: booleanQuerySchema.optional(),
    refType: z.enum(DOC_REF_TYPES).optional(),
    refId: idSchema.optional(),
    from: businessDateSchema.optional(),
    to: businessDateSchema.optional(),
  },
}).refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface TaskDto {
  readonly id: string;
  readonly branch: BranchRefDto;
  readonly title: string;
  readonly description: string | null;
  readonly priority: TaskPriority;
  readonly status: TaskStatus;
  readonly source: TaskSource;
  readonly template: { readonly id: string; readonly name: string } | null;
  readonly dueAt: string | null;
  readonly overdue: boolean;
  readonly assignedTo: UserRefDto | null;
  readonly assignedRole: {
    readonly id: string;
    readonly key: string;
    readonly name: string;
  } | null;
  readonly ref: { readonly type: DocRefType; readonly id: string } | null;
  readonly checklist: readonly ChecklistItemDto[];
  readonly progress: { readonly done: number; readonly total: number };
  readonly createdBy: UserRefDto | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly completedBy: UserRefDto | null;
  /** True when completed after its due time. */
  readonly late: boolean;
}

export const taskTemplateBodySchema = z
  .strictObject({
    name: textSchema(120),
    title: textSchema(160),
    description: nullableTextSchema(2000).default(null),
    priority: z.enum(TASK_PRIORITIES).default("normal"),
    checklist: z.array(checklistItemInputSchema).min(1).max(MAX_CHECKLIST_ITEMS),
    recurrence: z.enum(TASK_RECURRENCES),
    /** Weekly: 0 = Sunday … 6 = Saturday. */
    weekday: z.int().min(0).max(6).nullable().default(null),
    /** Monthly: day 1–28. */
    monthDay: z.int().min(1).max(28).nullable().default(null),
    /** Local (Asia/Dhaka) time the task is due, "HH:MM". */
    dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use HH:MM" }),
    /** Empty: every active branch. */
    branchIds: z.array(idSchema).max(200).default([]),
    assignedToRoleId: idSchema.nullable().default(null),
    isActive: z.boolean().default(true),
  })
  .refine((body) => (body.recurrence === "weekly") === (body.weekday !== null), {
    error: "A weekly checklist needs its weekday (and only a weekly one)",
    path: ["weekday"],
  })
  .refine((body) => (body.recurrence === "monthly") === (body.monthDay !== null), {
    error: "A monthly checklist needs its day of the month (and only a monthly one)",
    path: ["monthDay"],
  });
export const createTaskTemplateBodySchema = taskTemplateBodySchema.and(
  z.strictObject({ id: idSchema }),
);
export type CreateTaskTemplateBody = z.input<typeof createTaskTemplateBodySchema>;

export const taskTemplateListQuerySchema = listQuerySchema({
  sort: ["name", "createdAt"],
  defaultSort: "name",
  filters: { active: z.enum(["active", "inactive", "all"]).default("all") },
});

export interface TaskTemplateDto {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly description: string | null;
  readonly priority: TaskPriority;
  readonly checklist: readonly { readonly label: string; readonly required: boolean }[];
  readonly recurrence: TaskRecurrence;
  readonly weekday: number | null;
  readonly monthDay: number | null;
  readonly dueTime: string;
  readonly branches: readonly BranchRefDto[];
  readonly assignedRole: {
    readonly id: string;
    readonly key: string;
    readonly name: string;
  } | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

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

export const taskCompletionQuerySchema = z
  .strictObject({
    from: businessDateSchema,
    to: businessDateSchema,
    branchId: idSchema.optional(),
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

/** WFL-05: completion tracking per branch over a period (by due date). */
export interface TaskCompletionRowDto {
  readonly branch: BranchRefDto;
  readonly total: number;
  readonly done: number;
  readonly onTime: number;
  readonly late: number;
  readonly open: number;
  readonly overdue: number;
  readonly cancelled: number;
  /** done ÷ (total − cancelled), basis points. */
  readonly completionBp: number;
}
