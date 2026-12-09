/**
 * Staff AI assistant (task 7.E21, AIA-01…02; D-226). Staff ask in plain English; the API asks
 * Claude, which may only look things up through the tools the asker holds the permission for:
 *
 * - SOP documents (`sop_documents`), written and published by `sop.manage`, each for every
 *   branch or one, and for every staff role or some;
 * - product information (the catalog search: price in the acting branch, stock with
 *   `stock.view`);
 * - the asker's task list;
 * - report questions (AIA-02), answered by the reporting store's pivot query (BIZ-02): the answer
 *   carries the query, a plain description of it and the SQL that ran.
 *
 * Every tool runs with the asker's own rights and branches, so the assistant can never show what
 * the asker could not open on a screen. Answers cite what they used as `[S1]`, `[S2]` …; each
 * key is a source of the answer (`AssistantSourceDto`).
 */
import { z } from "zod";

import type { AnalyticsQuery, AnalyticsResultDto } from "./analytics";
import {
  idSchema,
  ifUnmodifiedSinceSchema,
  listQuerySchema,
  nullableTextSchema,
  textSchema,
} from "./common";
import {
  SOP_BODY_MAX,
  SOP_STATUSES,
  type ASSISTANT_ANSWER_STATUSES,
  type ASSISTANT_SOURCE_TYPES,
  type ASSISTANT_TOOLS,
} from "../constants/assistant";
export {
  ASSISTANT_ANSWER_STATUSES,
  ASSISTANT_ANSWER_STATUS_LABELS,
  ASSISTANT_MAX_QUESTIONS_PER_CONVERSATION,
  ASSISTANT_SOURCE_TYPES,
  ASSISTANT_TOOLS,
  ASSISTANT_TOOL_INFO,
  SOP_BODY_MAX,
  SOP_STATUSES,
  SOP_STATUS_LABELS,
  assistantToolsFor,
  citedSourceKeys,
} from "../constants/assistant";
export type SopStatus = (typeof SOP_STATUSES)[number];

const SOP_TITLE_MAX = 200;
const SOP_TITLE_MIN = 3;
const SOP_CATEGORY_MAX = 60;
const SOP_MAX_ROLES = 30;

const sopFields = {
  title: textSchema(SOP_TITLE_MAX, SOP_TITLE_MIN),
  /** A heading to group documents, e.g. "Cash", "Opening and closing". */
  category: nullableTextSchema(SOP_CATEGORY_MAX).default(null),
  /** Plain text or Markdown. */
  body: textSchema(SOP_BODY_MAX),
  /** One branch, or null for every branch. */
  branchId: idSchema.nullable().default(null),
  /** Staff roles the document is for; empty = every staff role. */
  roleIds: z.array(idSchema).max(SOP_MAX_ROLES).default([]),
};

export const createSopBodySchema = z.strictObject(sopFields);

export const updateSopBodySchema = z
  .strictObject({
    title: sopFields.title.optional(),
    category: nullableTextSchema(SOP_CATEGORY_MAX).optional(),
    body: sopFields.body.optional(),
    branchId: idSchema.nullable().optional(),
    roleIds: z.array(idSchema).max(SOP_MAX_ROLES).optional(),
    ifUnmodifiedSince: ifUnmodifiedSinceSchema,
  })
  .refine(
    (body) =>
      Object.entries(body).some(
        ([key, value]) => key !== "ifUnmodifiedSince" && value !== undefined,
      ),
    { error: "Change at least one field" },
  );

export const sopListQuerySchema = listQuerySchema({
  sort: ["title", "updatedAt"],
  defaultSort: "title",
  filters: {
    status: z.enum(SOP_STATUSES).optional(),
    branchId: idSchema.optional(),
    category: z.string().trim().min(1).max(SOP_CATEGORY_MAX).optional(),
  },
});

export interface SopDocumentDto {
  readonly id: string;
  readonly title: string;
  readonly category: string | null;
  readonly body: string;
  readonly branch: { readonly id: string; readonly name: string } | null;
  readonly roles: readonly { readonly id: string; readonly name: string }[];
  readonly status: SopStatus;
  /** Goes up by one with every saved change; answers cite the version they read. */
  readonly version: number;
  readonly publishedAt: string | null;
  readonly createdBy: { readonly id: string; readonly name: string } | null;
  readonly updatedBy: { readonly id: string; readonly name: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export type AssistantTool = (typeof ASSISTANT_TOOLS)[number];
export type AssistantSourceType = (typeof ASSISTANT_SOURCE_TYPES)[number];
export type AssistantAnswerStatus = (typeof ASSISTANT_ANSWER_STATUSES)[number];
const QUESTION_MAX = 2000;

export const askAssistantBodySchema = z.strictObject({
  /** Continue a conversation of the asker's; absent = start a new one. */
  conversationId: idSchema.optional(),
  question: textSchema(QUESTION_MAX),
});

export const assistantConversationListQuerySchema = listQuerySchema({
  sort: ["updatedAt", "createdAt"],
  defaultSort: "-updatedAt",
  filters: {
    /** Another staff member's conversations (`assistant.review`). */
    userId: idSchema.optional(),
  },
});

/**
 * `GET /assistant/askers` (`assistant.review`, D-226 addendum): the staff who have assistant
 * conversations, for the reviewer's staff picker without `user.view`. Id and name only.
 */
export const assistantAskerListQuerySchema = listQuerySchema({
  sort: ["name"],
  defaultSort: "name",
});

export interface AssistantAskerDto {
  readonly id: string;
  readonly name: string;
}

/** Something an answer used: a document, a product, a task or a report query. */
export interface AssistantSourceDto {
  /** `S1`, `S2` … as the answer cites it. */
  readonly key: string;
  readonly type: AssistantSourceType;
  readonly id: string;
  readonly label: string;
  /** The SOP version read, for documents. */
  readonly version: number | null;
  /** The answer's text cites this key. */
  readonly cited: boolean;
}

/** AIA-02: a report question as it ran, so the asker sees exactly what was asked. */
export interface AssistantQueryDto {
  /** The source key of the result, e.g. `S3`. */
  readonly key: string;
  readonly query: AnalyticsQuery;
  /** The query in words: measures, cut by, period and filters with their names. */
  readonly description: string;
  /** The SQL that ran on the reporting store; `$1` … are `params`. */
  readonly sql: string;
  readonly params: readonly string[];
  /** The answer, with at most `assistant.reportRows` rows kept. */
  readonly result: AnalyticsResultDto;
}

export interface AssistantMessageDto {
  readonly id: string;
  readonly conversationId: string;
  readonly seq: number;
  readonly role: "user" | "assistant";
  readonly text: string;
  /** Answers only. */
  readonly status: AssistantAnswerStatus | null;
  readonly sources: readonly AssistantSourceDto[];
  readonly queries: readonly AssistantQueryDto[];
  readonly createdAt: string;
}

export interface AssistantConversationDto {
  readonly id: string;
  readonly title: string;
  readonly user: { readonly id: string; readonly name: string };
  readonly branch: { readonly id: string; readonly name: string } | null;
  readonly questions: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AssistantConversationDetailDto extends AssistantConversationDto {
  readonly messages: readonly AssistantMessageDto[];
}

export interface AskAssistantResultDto {
  readonly conversation: AssistantConversationDto;
  readonly question: AssistantMessageDto;
  readonly answer: AssistantMessageDto;
}

export interface AssistantStatusDto {
  /** The owner switched it on (`assistant.enabled`) and the server has a provider. */
  readonly available: boolean;
  /** Why not, in words, when it is not available. */
  readonly reason: string | null;
  readonly questionsToday: number;
  readonly dailyLimit: number;
  /** What this asker's assistant can look up. */
  readonly tools: readonly { readonly name: AssistantTool; readonly label: string }[];
}
