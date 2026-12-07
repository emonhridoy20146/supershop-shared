/**
 * Workflow (WFL-01…06, phase 7): the stored values of the approval and task tables. Rule, request
 * and inbox schemas are added by task 7.3, tasks and comments by 7.4.
 * Stored values: add new ones, never rename one.
 */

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
