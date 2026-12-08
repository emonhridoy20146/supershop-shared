/**
 * ONL-26 (D-208): WhatsApp order intake in the agent console. Messages customers send to the
 * shop's WhatsApp number become conversations; an agent claims one, reads the text, photos,
 * voice notes and locations, replies, and keys the order from it (source `whatsapp`). Free text
 * can be sent only within 24 hours of the customer's last message (WhatsApp's rule); after
 * that only the approved follow-up template.
 */
import { z } from "zod";
import { idSchema, listQuerySchema, textSchema } from "./common";

export const WHATSAPP_CONVERSATION_STATUSES = ["open", "closed"] as const;
export type WhatsappConversationStatus = (typeof WHATSAPP_CONVERSATION_STATUSES)[number];
export const WHATSAPP_CONVERSATION_STATUS_LABELS: Readonly<
  Record<WhatsappConversationStatus, string>
> = {
  open: "Open",
  closed: "Closed",
};

export const WHATSAPP_MESSAGE_DIRECTIONS = ["in", "out"] as const;
export type WhatsappMessageDirection = (typeof WHATSAPP_MESSAGE_DIRECTIONS)[number];

/** Stored values: add new ones, never rename one. */
export const WHATSAPP_MESSAGE_TYPES = [
  "text",
  "image",
  "document",
  "audio",
  "video",
  "sticker",
  "location",
  "interactive",
  "contacts",
  "template",
  "other",
] as const;
export type WhatsappMessageType = (typeof WHATSAPP_MESSAGE_TYPES)[number];
export const WHATSAPP_MESSAGE_TYPE_LABELS: Readonly<Record<WhatsappMessageType, string>> = {
  text: "Text",
  image: "Photo",
  document: "Document",
  audio: "Voice note",
  video: "Video",
  sticker: "Sticker",
  location: "Location",
  interactive: "Button reply",
  contacts: "Contact card",
  template: "Template message",
  other: "Unsupported message",
};

/** WhatsApp allows free text only this long after the customer's last message. */
export const WHATSAPP_REPLY_WINDOW_HOURS = 24;
/** WhatsApp's limit for one text message. */
export const WHATSAPP_TEXT_MAX = 4096;
/** Messages shown with one conversation (newest). */
export const WHATSAPP_THREAD_LIMIT = 200;
const NOTE_MAX = 300;

export const whatsappConversationListQuerySchema = listQuerySchema({
  sort: ["lastMessageAt"],
  defaultSort: "-lastMessageAt",
  filters: {
    status: z.enum(WHATSAPP_CONVERSATION_STATUSES).optional(),
    branchId: idSchema.optional(),
    /** `me`: claimed by the caller; `none`: nobody has claimed it. */
    assigned: z.enum(["me", "none"]).optional(),
    unread: z.stringbool().optional(),
  },
});

export const whatsappReplyBodySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    /** The reply's id: also the idempotency key. */
    id: idSchema,
    kind: z.literal("text"),
    text: textSchema(WHATSAPP_TEXT_MAX),
  }),
  /** Outside the 24-hour window: the approved template asking the customer to reply. */
  z.strictObject({ id: idSchema, kind: z.literal("follow_up") }),
]);
export type WhatsappReplyBody = z.input<typeof whatsappReplyBodySchema>;

export const whatsappAssignBodySchema = z.strictObject({
  /** Null releases the conversation. */
  userId: idSchema.nullable(),
});

export const whatsappTransferBodySchema = z.strictObject({
  branchId: idSchema,
  note: textSchema(NOTE_MAX).optional(),
});

export const whatsappCloseBodySchema = z.strictObject({ note: textSchema(NOTE_MAX).optional() });

export const whatsappLinkCustomerBodySchema = z.strictObject({ customerId: idSchema });

export interface WhatsappMessageDto {
  readonly id: string;
  readonly direction: WhatsappMessageDirection;
  readonly type: WhatsappMessageType;
  /** Text, caption, button title or the location's name and address. */
  readonly text: string | null;
  readonly media: {
    readonly mimeType: string;
    readonly filename: string | null;
    /** `GET /api/v1/whatsapp-inbox/messages/:id/media` streams it. */
    readonly url: string;
  } | null;
  readonly location: { readonly latE6: number; readonly lngE6: number } | null;
  /** Outbound: the delivery status from the message log (queued … read, failed, skipped). */
  readonly status: string | null;
  readonly error: string | null;
  readonly sentBy: { readonly id: string; readonly name: string } | null;
  readonly orderId: string | null;
  readonly at: string;
}

export interface WhatsappConversationDto {
  readonly id: string;
  readonly branch: { readonly id: string; readonly code: string; readonly name: string };
  /** National form (01XXXXXXXXX). */
  readonly phone: string;
  /** The WhatsApp profile name the customer uses. */
  readonly profileName: string | null;
  readonly customer: { readonly id: string; readonly name: string } | null;
  readonly status: WhatsappConversationStatus;
  readonly assignedTo: { readonly id: string; readonly name: string } | null;
  readonly unreadCount: number;
  readonly lastMessageAt: string;
  readonly lastInboundAt: string | null;
  /** Free text can be sent until then (null: the customer has not written yet). */
  readonly replyWindowEndsAt: string | null;
  readonly replyWindowOpen: boolean;
  readonly lastMessage: {
    readonly direction: WhatsappMessageDirection;
    readonly type: WhatsappMessageType;
    readonly text: string | null;
  } | null;
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly status: string;
    readonly totalPaisa: number;
  }[];
  readonly closedAt: string | null;
  readonly createdAt: string;
}

export interface WhatsappConversationDetailDto extends WhatsappConversationDto {
  /** Oldest first; the newest `WHATSAPP_THREAD_LIMIT`. */
  readonly messages: readonly WhatsappMessageDto[];
}

/** The products a customer's message seems to ask for (the agent confirms each line). */
export interface WhatsappOrderSuggestionDto {
  readonly lines: readonly {
    /** The line of the customer's message. */
    readonly text: string;
    /** Quantity read from the line in the product's base unit (milli-units), if any. */
    readonly qtyMilli: number | null;
    readonly matches: readonly {
      readonly variantId: string;
      readonly sku: string;
      readonly name: string;
      readonly pricePaisa: number;
    }[];
  }[];
}
