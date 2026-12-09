/**
 * Customer service (SVC-01…08, phase 7): tickets with SLA timers and linked actions, warranty
 * service for serialised goods, and product recalls (task 7.15, D-182).
 * Stored values: add new ones, never rename one.
 */
import { z } from "zod";
import { paisa } from "../money";
import {
  businessDateSchema,
  idSchema,
  instantSchema,
  isOrderedDateRange,
  listQuerySchema,
  ORDERED_RANGE_ERROR,
  nonNegativePaisaSchema,
  nullableTextSchema,
  positivePaisaSchema,
  serialNoSchema,
  textSchema,
} from "./common";
import {
  CUSTOMER_TICKET_CHANNELS,
  RECALL_AUTHORITIES,
  RECALL_AUTHORITY_METHODS,
  RECALL_DISCLOSURE_KINDS,
  RECALL_PUBLIC_CHANNELS,
  RECALL_SEVERITIES,
  RECALL_STATUSES,
  TICKET_ACTION_REFS,
  TICKET_ACTION_REF_TYPES,
  TICKET_ACTION_TYPES,
  TICKET_CATEGORIES,
  TICKET_CHANNELS,
  TICKET_PRIORITIES,
  TICKET_RESOLUTIONS,
  TICKET_STATUSES,
  TICKET_STATUTORY_FILTERS,
  WARRANTY_SERVICE_STATUSES,
  type TICKET_MESSAGE_KINDS,
} from "../constants/service";
export {
  CUSTOMER_TICKET_CHANNELS,
  DEFAULT_TICKET_SLA,
  ONLINE_COMPLAINT_CHANNELS,
  RECALL_AUTHORITIES,
  RECALL_AUTHORITY_LABELS,
  RECALL_AUTHORITY_METHODS,
  RECALL_DISCLOSURE_KINDS,
  RECALL_PUBLIC_CHANNELS,
  RECALL_PUBLIC_CHANNEL_LABELS,
  RECALL_SEVERITIES,
  RECALL_SEVERITY_LABELS,
  RECALL_STATUSES,
  RECALL_STATUS_LABELS,
  STATUTORY_RESPONSE_MAX_HOURS,
  TICKET_ACTION_REFS,
  TICKET_ACTION_REF_TYPES,
  TICKET_ACTION_TYPES,
  TICKET_ACTION_TYPE_LABELS,
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_CHANNELS,
  TICKET_CHANNEL_LABELS,
  TICKET_MESSAGE_KINDS,
  TICKET_MESSAGE_KIND_LABELS,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_RESOLUTIONS,
  TICKET_RESOLUTION_LABELS,
  TICKET_STATUSES,
  TICKET_STATUS_LABELS,
  TICKET_STATUTORY_FILTERS,
  TICKET_TRANSITIONS,
  WARRANTY_SERVICE_STATUSES,
  WARRANTY_SERVICE_STATUS_LABELS,
  WARRANTY_SERVICE_TRANSITIONS,
  isOnlineComplaint,
} from "../constants/service";
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export type TicketChannel = (typeof TICKET_CHANNELS)[number];
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type WarrantyServiceStatus = (typeof WARRANTY_SERVICE_STATUSES)[number];
export type RecallStatus = (typeof RECALL_STATUSES)[number];

// SLA (SVC-02) ----------------------------------------------------------------------------------

const slaHoursByPriority = z.strictObject({
  low: z.int().min(1).max(720),
  normal: z.int().min(1).max(720),
  high: z.int().min(1).max(720),
  urgent: z.int().min(1).max(720),
});
/** Setting `sales.ticketSlaHours`: hours to the first reply and to resolution, per priority. */
export const ticketSlaSchema = z
  .strictObject({ firstResponse: slaHoursByPriority, resolution: slaHoursByPriority })
  .refine(
    (sla) =>
      TICKET_PRIORITIES.every(
        (priority) => sla.firstResponse[priority] <= sla.resolution[priority],
      ),
    { error: "The first reply cannot be due after the resolution" },
  );
export type TicketSla = z.output<typeof ticketSlaSchema>;
export type TicketResolution = (typeof TICKET_RESOLUTIONS)[number];
export type TicketMessageKind = (typeof TICKET_MESSAGE_KINDS)[number];
export type TicketActionType = (typeof TICKET_ACTION_TYPES)[number];
export type TicketActionRefType = (typeof TICKET_ACTION_REF_TYPES)[number];

const MAX_TICKET_FILES = 10;
const fileIdsSchema = z.array(idSchema).max(MAX_TICKET_FILES).default([]);
const batchNoSchema = z.string().trim().min(1).max(60);

// Tickets ---------------------------------------------------------------------------------------

export const createTicketBodySchema = z
  .strictObject({
    id: idSchema,
    branchId: idSchema,
    customerId: idSchema.nullable().default(null),
    /** Who to call back when the person is not a registered customer. */
    contactName: nullableTextSchema(120).default(null),
    contactPhone: z.string().trim().min(6).max(20).nullable().default(null),
    channel: z.enum(TICKET_CHANNELS),
    category: z.enum(TICKET_CATEGORIES),
    priority: z.enum(TICKET_PRIORITIES).default("normal"),
    subject: textSchema(160),
    description: textSchema(4000),
    /** SVC-07: the receipt, order, product, batch or serial unit it is about. */
    saleId: idSchema.nullable().default(null),
    orderId: idSchema.nullable().default(null),
    variantId: idSchema.nullable().default(null),
    batchNo: batchNoSchema.nullable().default(null),
    serialNo: serialNoSchema.nullable().default(null),
    assignedTo: idSchema.nullable().default(null),
    fileIds: fileIdsSchema,
  })
  .refine(
    (body) => body.customerId !== null || body.contactName !== null || body.contactPhone !== null,
    {
      error: "Choose the customer or give a name or phone number to reply to",
      path: ["customerId"],
    },
  )
  .refine((body) => body.serialNo === null || body.variantId !== null, {
    error: "Choose the product the serial number belongs to",
    path: ["variantId"],
  });

export const updateTicketBodySchema = z
  .strictObject({
    priority: z.enum(TICKET_PRIORITIES).optional(),
    category: z.enum(TICKET_CATEGORIES).optional(),
    subject: textSchema(160).optional(),
    assignedTo: idSchema.nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    error: "Change at least one field",
  });

export const ticketStatusBodySchema = z
  .strictObject({
    status: z.enum(TICKET_STATUSES),
    resolutionCode: z.enum(TICKET_RESOLUTIONS).optional(),
    note: nullableTextSchema(2000).default(null),
  })
  .refine((body) => body.status !== "resolved" || body.resolutionCode !== undefined, {
    error: "Choose how it was resolved",
    path: ["resolutionCode"],
  });

export const ticketMessageBodySchema = z.strictObject({
  id: idSchema,
  kind: z.enum(["note", "reply"]),
  body: textSchema(4000),
  fileIds: fileIdsSchema,
  /** Replies also go to the customer by SMS / e-mail / app (default on). */
  notifyCustomer: z.boolean().default(true),
});

export const ticketActionBodySchema = z
  .strictObject({
    id: idSchema,
    type: z.enum(TICKET_ACTION_TYPES),
    refType: z.enum(TICKET_ACTION_REF_TYPES).nullable().default(null),
    refId: idSchema.nullable().default(null),
    /** Wallet credit only: the amount put in the customer's wallet. */
    amountPaisa: positivePaisaSchema.nullable().default(null),
    note: textSchema(500),
  })
  .refine(
    (body) =>
      body.type === "wallet_credit"
        ? body.amountPaisa !== null && body.refType === null && body.refId === null
        : body.amountPaisa === null &&
          body.refId !== null &&
          body.refType !== null &&
          (TICKET_ACTION_REFS[body.type] as readonly string[]).includes(body.refType),
    {
      error: "A wallet credit takes an amount; other actions point at their document",
      path: ["type"],
    },
  );

const TICKET_QUEUES = ["mine", "unassigned", "overdue", "open"] as const;
export const ticketListQuerySchema = listQuerySchema({
  sort: ["createdAt", "resolutionDueAt", "priority", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum(TICKET_STATUSES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    category: z.enum(TICKET_CATEGORIES).optional(),
    channel: z.enum(TICKET_CHANNELS).optional(),
    branchId: idSchema.optional(),
    assignedTo: idSchema.optional(),
    customerId: idSchema.optional(),
    /** `open` = not resolved or closed; `overdue` = an SLA timer has run out. */
    queue: z.enum(TICKET_QUEUES).optional(),
    statutory: z.enum(TICKET_STATUTORY_FILTERS).optional(),
  },
});

/** A customer opens a ticket from the web shop or the app (SVC-01). */
export const storeTicketBodySchema = z.strictObject({
  id: idSchema,
  channel: z.enum(CUSTOMER_TICKET_CHANNELS).default("storefront"),
  category: z.enum(TICKET_CATEGORIES),
  subject: textSchema(160),
  description: textSchema(4000),
  orderId: idSchema.nullable().default(null),
  fileIds: fileIdsSchema,
});
export const storeTicketMessageBodySchema = z.strictObject({
  id: idSchema,
  body: textSchema(4000),
  fileIds: fileIdsSchema,
});
export const storeTicketListQuerySchema = listQuerySchema({
  sort: ["createdAt"],
  defaultSort: "-createdAt",
  filters: { status: z.enum(TICKET_STATUSES).optional() },
});

interface Named {
  readonly id: string;
  readonly name: string;
}

export interface TicketSlaDto {
  readonly firstResponseDueAt: string;
  readonly firstRespondedAt: string | null;
  readonly resolutionDueAt: string;
  /** While waiting for the customer the resolution timer is paused. */
  readonly pausedSince: string | null;
  readonly firstResponseBreached: boolean;
  readonly resolutionBreached: boolean;
}

/** SVC-06: the statutory first-response deadline of an online complaint (never paused). */
export interface TicketStatutoryDto {
  readonly dueAt: string;
  readonly respondedAt: string | null;
  /** Answered after the deadline, or still unanswered past it. */
  readonly breached: boolean;
  readonly warnedAt: string | null;
}

export interface TicketDto {
  readonly id: string;
  readonly number: string;
  readonly branch: Named;
  readonly customer: (Named & { readonly phone: string | null }) | null;
  readonly contactName: string | null;
  readonly contactPhone: string | null;
  readonly channel: TicketChannel;
  readonly category: TicketCategory;
  readonly priority: TicketPriority;
  readonly status: TicketStatus;
  readonly subject: string;
  readonly description: string;
  readonly sale: { readonly id: string; readonly number: string } | null;
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string } | null;
  readonly batchNo: string | null;
  readonly serial: { readonly id: string; readonly serialNo: string } | null;
  readonly assignedTo: Named | null;
  readonly sla: TicketSlaDto;
  /** Null when the ticket is not an online complaint. */
  readonly statutory: TicketStatutoryDto | null;
  readonly resolutionCode: TicketResolution | null;
  readonly resolutionNote: string | null;
  readonly resolvedAt: string | null;
  readonly closedAt: string | null;
  readonly reopenedCount: number;
  readonly fileIds: readonly string[];
  readonly createdBy: Named | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TicketMessageDto {
  readonly id: string;
  readonly kind: TicketMessageKind;
  readonly body: string;
  readonly fileIds: readonly string[];
  /** Staff author; null when the customer wrote it. */
  readonly author: Named | null;
  readonly createdAt: string;
}

export interface TicketActionDto {
  readonly id: string;
  readonly type: TicketActionType;
  readonly refType: TicketActionRefType | null;
  readonly refId: string | null;
  /** The linked document's number, when it has one. */
  readonly refNumber: string | null;
  readonly amountPaisa: number | null;
  readonly note: string;
  readonly createdBy: Named;
  readonly createdAt: string;
}

export interface TicketDetailDto extends TicketDto {
  readonly messages: readonly TicketMessageDto[];
  readonly actions: readonly TicketActionDto[];
  readonly warrantyServices: readonly {
    readonly id: string;
    readonly number: string;
    readonly status: WarrantyServiceStatus;
  }[];
}

/** What the customer sees: no internal notes, no staff names. */
export interface StoreTicketDto {
  readonly id: string;
  readonly number: string;
  readonly category: TicketCategory;
  readonly status: TicketStatus;
  readonly subject: string;
  readonly description: string;
  readonly order: { readonly id: string; readonly number: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly {
    readonly id: string;
    readonly fromCustomer: boolean;
    readonly body: string;
    readonly fileIds: readonly string[];
    readonly createdAt: string;
  }[];
}

export const warrantyCheckQuerySchema = z.strictObject({
  variantId: idSchema.optional(),
  serialNo: serialNoSchema,
});

export interface WarrantyCheckDto {
  readonly serial: { readonly id: string; readonly serialNo: string; readonly status: string };
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly soldOn: string | null;
  readonly sale: { readonly id: string; readonly number: string } | null;
  readonly customer: Named | null;
  readonly warrantyUntil: string | null;
  readonly underWarranty: boolean;
  /** An unfinished job for this unit, if any. */
  readonly openJob: { readonly id: string; readonly number: string } | null;
}

export const createWarrantyServiceBodySchema = z.strictObject({
  id: idSchema,
  branchId: idSchema,
  serialId: idSchema,
  ticketId: idSchema.nullable().default(null),
  fault: textSchema(2000),
  /** What came in with the unit (charger, box …). */
  accessories: nullableTextSchema(500).default(null),
  /** Out of warranty: the agreed service charge (collected through a sale). */
  chargePaisa: nonNegativePaisaSchema.default(paisa(0)),
  expectedBy: businessDateSchema.nullable().default(null),
});

export const warrantyServiceStatusBodySchema = z
  .strictObject({
    status: z.enum(WARRANTY_SERVICE_STATUSES),
    note: nullableTextSchema(2000).default(null),
    /** Sent to the supplier: which supplier (defaults to the one it was bought from). */
    supplierId: idSchema.nullable().default(null),
    /** Replaced: the new unit's serial number. */
    replacementSerialNo: serialNoSchema.nullable().default(null),
    /** Tell the customer by SMS (default on). */
    notifyCustomer: z.boolean().default(true),
  })
  .refine((body) => body.status !== "replaced" || body.replacementSerialNo !== null, {
    error: "Enter the serial number of the replacement unit",
    path: ["replacementSerialNo"],
  });

export const warrantyServiceListQuerySchema = listQuerySchema({
  sort: ["createdAt", "number"],
  defaultSort: "-createdAt",
  filters: {
    status: z.enum([...WARRANTY_SERVICE_STATUSES, "active"]).optional(),
    branchId: idSchema.optional(),
    customerId: idSchema.optional(),
    supplierId: idSchema.optional(),
    ticketId: idSchema.optional(),
  },
});

export interface WarrantyServiceEventDto {
  readonly status: WarrantyServiceStatus;
  readonly note: string | null;
  readonly at: string;
  readonly by: Named;
}

export interface WarrantyServiceDto {
  readonly id: string;
  readonly number: string;
  readonly branch: Named;
  readonly ticket: { readonly id: string; readonly number: string } | null;
  readonly serial: { readonly id: string; readonly serialNo: string };
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly customer: Named | null;
  readonly underWarranty: boolean;
  readonly warrantyUntil: string | null;
  readonly fault: string;
  readonly accessories: string | null;
  readonly chargePaisa: number;
  readonly expectedBy: string | null;
  readonly status: WarrantyServiceStatus;
  readonly supplier: Named | null;
  readonly replacementSerialNo: string | null;
  readonly events: readonly WarrantyServiceEventDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}
export type RecallSeverity = (typeof RECALL_SEVERITIES)[number];

const MAX_RECALL_ITEMS = 100;
export const createRecallBodySchema = z
  .strictObject({
    id: idSchema,
    reason: textSchema(1000),
    severity: z.enum(RECALL_SEVERITIES),
    /** What buyers are asked to do (sent in the notice). */
    customerAction: textSchema(300),
    items: z
      .array(
        z.strictObject({
          variantId: idSchema,
          /** Null recalls every batch of the SKU, including stock without a batch. */
          batchNo: batchNoSchema.nullable().default(null),
        }),
      )
      .min(1)
      .max(MAX_RECALL_ITEMS),
  })
  .refine(
    (body) =>
      new Set(body.items.map((item) => `${item.variantId}|${item.batchNo ?? ""}`)).size ===
      body.items.length,
    { error: "Each product and batch once", path: ["items"] },
  );

export const recallNotifyBodySchema = z.strictObject({
  /** Also try again the buyers a message failed to reach. */
  retryFailed: z.boolean().default(false),
});

export const closeRecallBodySchema = z.strictObject({ note: textSchema(1000) });

export const recallListQuerySchema = listQuerySchema({
  sort: ["openedAt", "number"],
  defaultSort: "-openedAt",
  filters: {
    status: z.enum(RECALL_STATUSES).optional(),
    variantId: idSchema.optional(),
  },
});
export const recallSalesQuerySchema = listQuerySchema({
  sort: ["soldAt"],
  defaultSort: "-soldAt",
  filters: { branchId: idSchema.optional() },
});

export interface RecallItemDto {
  readonly variant: { readonly id: string; readonly sku: string; readonly name: string };
  readonly batchNo: string | null;
  /** Blocked stock still on hand, per branch in the caller's view. */
  readonly onHand: readonly { readonly branch: Named; readonly qtyMilli: number }[];
  readonly soldQtyMilli: number;
}

export interface RecallDto {
  readonly id: string;
  readonly number: string;
  readonly reason: string;
  readonly severity: RecallSeverity;
  readonly customerAction: string;
  readonly status: RecallStatus;
  readonly items: readonly RecallItemDto[];
  readonly salesCount: number;
  readonly customersCount: number;
  readonly notifiedCount: number;
  readonly openedBy: Named;
  readonly openedAt: string;
  readonly closedBy: Named | null;
  readonly closedAt: string | null;
  readonly closeNote: string | null;
  /** SVC-08: when the authority must have been told by (`sales.recallAuthorityNoticeHours`). */
  readonly authorityNoticeDueAt: string;
  readonly authorityNotified: boolean;
  readonly publicNoticeGiven: boolean;
  readonly disclosures: readonly RecallDisclosureDto[];
}

export interface RecallSaleDto {
  readonly sale: { readonly id: string; readonly number: string };
  readonly branch: Named;
  readonly soldAt: string;
  readonly customer: (Named & { readonly phone: string | null }) | null;
  readonly variant: { readonly id: string; readonly sku: string };
  readonly batchNo: string | null;
  readonly qtyMilli: number;
  readonly notified: boolean;
}

export interface RecallNotifyResultDto {
  readonly sent: number;
  readonly failed: number;
  /** Customers with no phone number or e-mail to reach. */
  readonly unreachable: number;
  /** Still to send (call again). */
  readonly remaining: number;
}

// Statutory complaint report (SVC-06) -------------------------------------------------------------

export const statutoryComplaintReportQuerySchema = z
  .strictObject({
    branchId: idSchema.optional(),
    from: businessDateSchema,
    to: businessDateSchema,
  })
  .refine(isOrderedDateRange, ORDERED_RANGE_ERROR);

export interface StatutoryComplaintCountsDto {
  readonly received: number;
  readonly answeredInTime: number;
  readonly answeredLate: number;
  /** Not answered yet and not yet due. */
  readonly waiting: number;
  /** Not answered and past the deadline. */
  readonly overdue: number;
  /** Answered in time ÷ (all but waiting), basis points; null when none counted. */
  readonly complianceBp: number | null;
  readonly medianResponseMinutes: number | null;
}

export interface StatutoryComplaintReportDto extends StatutoryComplaintCountsDto {
  readonly from: string;
  readonly to: string;
  readonly responseHours: number;
  readonly branches: readonly (StatutoryComplaintCountsDto & { readonly branch: Named })[];
}
export type RecallDisclosureKind = (typeof RECALL_DISCLOSURE_KINDS)[number];
export type RecallAuthority = (typeof RECALL_AUTHORITIES)[number];
export type RecallAuthorityMethod = (typeof RECALL_AUTHORITY_METHODS)[number];
export type RecallPublicChannel = (typeof RECALL_PUBLIC_CHANNELS)[number];

const MAX_DISCLOSURE_FILES = 10;

export const recallDisclosureBodySchema = z
  .strictObject({
    id: idSchema,
    kind: z.enum(RECALL_DISCLOSURE_KINDS),
    /** Authority notices: who was told and how. */
    authority: z.enum(RECALL_AUTHORITIES).nullable().default(null),
    method: z.enum(RECALL_AUTHORITY_METHODS).nullable().default(null),
    /** Public notices: where it was published. */
    channel: z.enum(RECALL_PUBLIC_CHANNELS).nullable().default(null),
    /** The office, officer or publication. */
    recipient: textSchema(200),
    /** Letter number, e-mail id, portal reference or the notice's link. */
    reference: nullableTextSchema(300).default(null),
    madeAt: instantSchema,
    summary: textSchema(2000),
    fileIds: z.array(idSchema).max(MAX_DISCLOSURE_FILES).default([]),
  })
  .refine(
    (body) =>
      body.kind === "authority"
        ? body.authority !== null && body.method !== null && body.channel === null
        : body.channel !== null && body.authority === null && body.method === null,
    {
      error: "An authority notice names the authority and how; a public notice where it ran",
      path: ["kind"],
    },
  );
export type RecallDisclosureBody = z.output<typeof recallDisclosureBodySchema>;

export interface RecallDisclosureDto {
  readonly id: string;
  readonly kind: RecallDisclosureKind;
  readonly authority: RecallAuthority | null;
  readonly method: RecallAuthorityMethod | null;
  readonly channel: RecallPublicChannel | null;
  readonly recipient: string;
  readonly reference: string | null;
  readonly madeAt: string;
  readonly summary: string;
  readonly fileIds: readonly string[];
  readonly createdBy: Named;
  readonly createdAt: string;
}
