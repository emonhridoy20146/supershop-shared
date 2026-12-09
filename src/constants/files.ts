/**
 * Zod-free constants of `schemas/files.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/files.ts` re-exports them.
 */
import type { FilePurpose, FilePurposeLimits } from "../schemas/files";

export const FILE_PURPOSES = [
  "business_logo",
  "document_attachment",
  "catalog_image",
  "display_image",
  "payment_qr",
  "banner_image",
  "supplier_document",
  "employee_document",
  "delivery_proof",
  "transfer_slip",
  "dispute_evidence",
  "order_problem_photo",
  "whatsapp_media",
] as const;

const MB = 1024 * 1024;

export const FILE_PURPOSE_LIMITS: Readonly<Record<FilePurpose, FilePurposeLimits>> = {
  business_logo: {
    label: "Business logo",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
  document_attachment: {
    label: "Document attachment",
    maxBytes: 10 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png"],
    visibility: "private",
  },
  /** SRM-10: supplier licences, certificates and agreements, private. */
  supplier_document: {
    label: "Supplier document",
    maxBytes: 10 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png"],
    visibility: "private",
  },
  /** HRM-01: appointment letters, NID copies, certificates — private personal data. */
  employee_document: {
    label: "Employee document",
    maxBytes: 10 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png"],
    visibility: "private",
  },
  /** ONL-15 (D-172): the rider's photo of the handover; private, re-encoded (no GPS left). */
  delivery_proof: {
    label: "Proof of delivery photo",
    maxBytes: 8 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "private",
  },
  /** Product photos and category pictures (CAT-07): public, re-encoded to WebP by the API. */
  catalog_image: {
    label: "Product or category image",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
  /** Customer-display logo and idle-screen pictures (CFD-02). */
  display_image: {
    label: "Customer display picture",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
  /** A static merchant QR code shown when its payment method is chosen (CFD-04); kept lossless. */
  payment_qr: {
    label: "Payment QR code",
    maxBytes: 2 * MB,
    accept: ["image/png", "image/webp", "image/jpeg"],
    visibility: "public",
  },
  /** Storefront and customer-display banners (ONL-13), wide pictures re-encoded to WebP. */
  banner_image: {
    label: "Banner picture",
    maxBytes: 5 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "public",
  },
  /** CRD-19 (D-201): a customer's bank transfer receipt sent with a repayment claim. */
  transfer_slip: {
    label: "Bank transfer receipt",
    maxBytes: 5 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    visibility: "private",
  },
  /** ONL-24 (D-207): a customer's photo of a problem with a delivered order. */
  order_problem_photo: {
    label: "Order problem photo",
    maxBytes: 10 * MB,
    accept: ["image/jpeg", "image/png", "image/webp"],
    visibility: "private",
  },
  /** PAY-11 (D-203): what the shop sends the acquirer to answer a payment dispute. */
  dispute_evidence: {
    label: "Dispute evidence",
    maxBytes: 10 * MB,
    accept: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    visibility: "private",
  } /**
   * ONL-26 (D-208): a photo, voice note, video or document a customer sent on WhatsApp, kept by
   * the system when an agent first opens it. Never uploaded by hand.
   */,
  whatsapp_media: {
    label: "WhatsApp media",
    maxBytes: 16 * MB,
    accept: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
      "audio/ogg",
      "audio/mpeg",
      "audio/mp4",
      "audio/aac",
      "video/mp4",
      "video/3gpp",
    ],
    visibility: "private",
  },
};
