/**
 * Zod-free constants of `schemas/whatsapp-inbox.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/whatsapp-inbox.ts` re-exports them.
 */
import type { WhatsappConversationStatus, WhatsappMessageType } from "../schemas/whatsapp-inbox";

export const WHATSAPP_CONVERSATION_STATUSES = ["open", "closed"] as const;

export const WHATSAPP_CONVERSATION_STATUS_LABELS: Readonly<
  Record<WhatsappConversationStatus, string>
> = {
  open: "Open",
  closed: "Closed",
};

export const WHATSAPP_MESSAGE_DIRECTIONS = ["in", "out"] as const;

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
