/**
 * Zod-free constants of `schemas/privacy-governance.ts` (CUS-09…14, task 8.E1, D-243): stored values, labels
 * and limits a client can import without loading zod. `schemas/privacy-governance.ts` re-exports them.
 */
import type {
  BreachNoticeMethod,
  BreachRisk,
  BreachStatus,
  DataRequestChannel,
  DataRequestStatus,
  DataRequestType,
  IdentityCheckMethod,
  LawfulBasis,
  PersonalDataClass,
  PersonalDataProtection,
  DataSubjectKind,
} from "../schemas/privacy-governance";

/** CUS-11: the classes every personal-data field is tagged with. */
export const PERSONAL_DATA_CLASSES = [
  "identity",
  "contact",
  "location",
  "financial",
  "behavioural",
  "sensitive",
] as const;

export const PERSONAL_DATA_CLASS_LABELS: Readonly<Record<PersonalDataClass, string>> = {
  identity: "Identity (name, date of birth, ID numbers)",
  contact: "Contact (phone, email)",
  location: "Location (addresses, map positions)",
  financial: "Financial (bank and wallet details, credit)",
  behavioural: "Behaviour (purchases, visits, preferences)",
  sensitive: "Sensitive (health, prescriptions, complaints)",
};

/** CUS-12 (D-244): how a personal-data column is kept at rest. */
export const PERSONAL_DATA_PROTECTIONS = ["sealed", "search_index", "plain"] as const;

export const PERSONAL_DATA_PROTECTION_LABELS: Readonly<Record<PersonalDataProtection, string>> = {
  sealed: "Encrypted at rest",
  search_index: "Search index (keyed hash, cannot be read back)",
  plain: "Stored as written",
};

/** Whose data an activity processes. */
export const DATA_SUBJECT_KINDS = [
  "customer",
  "staff",
  "supplier_contact",
  "business_buyer",
  "rider",
  "investor",
] as const;

export const DATA_SUBJECT_KIND_LABELS: Readonly<Record<DataSubjectKind, string>> = {
  customer: "Customers",
  staff: "Staff",
  supplier_contact: "Supplier contacts",
  business_buyer: "Business customers' buyers",
  rider: "Delivery riders",
  investor: "Investors and franchisees",
};

export const LAWFUL_BASES = [
  "consent",
  "contract",
  "legal_obligation",
  "vital_interests",
  "public_task",
  "legitimate_interests",
] as const;

export const LAWFUL_BASIS_LABELS: Readonly<Record<LawfulBasis, string>> = {
  consent: "Consent",
  contract: "Contract with the person",
  legal_obligation: "Legal obligation",
  vital_interests: "Vital interests",
  public_task: "Public task",
  legitimate_interests: "Legitimate interests",
};

export const BREACH_RISKS = ["low", "medium", "high"] as const;

export const BREACH_RISK_LABELS: Readonly<Record<BreachRisk, string>> = {
  low: "Low: unlikely to harm anyone",
  medium: "Medium: the authority must be told",
  high: "High: the authority and the people affected must be told",
};

/** open → assessed → contained → closed. */
export const BREACH_STATUSES = ["open", "assessed", "contained", "closed"] as const;

export const BREACH_STATUS_LABELS: Readonly<Record<BreachStatus, string>> = {
  open: "Open",
  assessed: "Assessed",
  contained: "Contained",
  closed: "Closed",
};

export const BREACH_NOTICE_METHODS = [
  "sms",
  "email",
  "letter",
  "phone_call",
  "in_person",
  "public_notice",
] as const;

export const BREACH_NOTICE_METHOD_LABELS: Readonly<Record<BreachNoticeMethod, string>> = {
  sms: "SMS",
  email: "Email",
  letter: "Letter",
  phone_call: "Phone call",
  in_person: "In person",
  public_notice: "Public notice",
};

export const PROCESSING_NAME_MAX = 120;
export const PROCESSING_TEXT_MAX = 2000;
export const PROCESSING_RECIPIENT_MAX = 120;
export const PROCESSING_RECIPIENTS_MAX = 30;
export const BREACH_TITLE_MAX = 200;
export const BREACH_TEXT_MAX = 4000;
export const BREACH_REFERENCE_MAX = 80;
/** CUS-14: the register is kept at least this long after an activity is retired. */
export const PROCESSING_REGISTER_KEEP_YEARS = 5;

/** Which notices a risk level needs (D-243): medium and high the authority, high also the people. */
export function breachNoticesFor(risk: BreachRisk | null): {
  readonly authority: boolean;
  readonly subjects: boolean;
} {
  return { authority: risk === "medium" || risk === "high", subjects: risk === "high" };
}

/** CUS-09: what a customer asks for. Objection stops marketing and profiling. */
export const DATA_REQUEST_TYPES = ["access", "correction", "erasure", "objection"] as const;

export const DATA_REQUEST_TYPE_LABELS: Readonly<Record<DataRequestType, string>> = {
  access: "Copy of my data",
  correction: "Correct my data",
  erasure: "Erase my data",
  objection: "Stop marketing and profiling",
};

export const DATA_REQUEST_CHANNELS = ["counter", "phone", "app", "web", "email", "letter"] as const;

export const DATA_REQUEST_CHANNEL_LABELS: Readonly<Record<DataRequestChannel, string>> = {
  counter: "At the counter",
  phone: "Phone call",
  app: "Customer app",
  web: "Online account",
  email: "Email",
  letter: "Letter",
};

/** received → verified → fulfilled, or rejected. */
export const DATA_REQUEST_STATUSES = ["received", "verified", "fulfilled", "rejected"] as const;

export const DATA_REQUEST_STATUS_LABELS: Readonly<Record<DataRequestStatus, string>> = {
  received: "Received",
  verified: "Identity checked",
  fulfilled: "Done",
  rejected: "Refused",
};

/** How staff checked who is asking. A signed-in customer is checked by their sign-in code. */
export const IDENTITY_CHECK_METHODS = [
  "photo_id_in_person",
  "otp_to_registered_mobile",
  "signed_in_account",
  "signed_letter_with_id",
] as const;

export const IDENTITY_CHECK_METHOD_LABELS: Readonly<Record<IdentityCheckMethod, string>> = {
  photo_id_in_person: "Photo ID seen in person",
  otp_to_registered_mobile: "Code sent to the registered mobile",
  signed_in_account: "Signed in to their own account",
  signed_letter_with_id: "Signed letter with a copy of ID",
};

export const DATA_REQUEST_TEXT_MAX = 2000;
