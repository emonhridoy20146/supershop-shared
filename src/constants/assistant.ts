/**
 * Zod-free constants of `schemas/assistant.ts` (8.5, D-239): stored values, labels and
 * limits a client can import without loading zod. `schemas/assistant.ts` re-exports them.
 */
import type { Permission } from "../permissions";
import type { AssistantAnswerStatus, AssistantTool, SopStatus } from "../schemas/assistant";

// SOP documents ------------------------------------------------------------------------------------

export const SOP_STATUSES = ["draft", "published", "archived"] as const;

export const SOP_STATUS_LABELS: Readonly<Record<SopStatus, string>> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

const CITATION_OPEN = "[S";

/** About 30 printed pages. */
export const SOP_BODY_MAX = 100_000;

// The assistant -------------------------------------------------------------------------------------

/** The tools the assistant may use, each only for an asker holding its permission. */
export const ASSISTANT_TOOLS = [
  "search_sops",
  "find_products",
  "product_stock",
  "my_tasks",
  "find_report_filters",
  "run_report",
] as const;

export const ASSISTANT_TOOL_INFO: Readonly<
  Record<AssistantTool, { readonly label: string; readonly permission: Permission }>
> = {
  search_sops: { label: "SOP documents", permission: "assistant.use" },
  find_products: { label: "Product information and prices", permission: "product.view" },
  product_stock: { label: "Stock by branch", permission: "stock.view" },
  my_tasks: { label: "Your task list", permission: "task.view" },
  find_report_filters: { label: "Branches, categories and brands", permission: "analytics.view" },
  run_report: { label: "Report questions (reporting store)", permission: "analytics.view" },
};

export const ASSISTANT_SOURCE_TYPES = ["sop", "product", "task", "report"] as const;

export const ASSISTANT_ANSWER_STATUSES = ["answered", "refused", "incomplete"] as const;

export const ASSISTANT_ANSWER_STATUS_LABELS: Readonly<Record<AssistantAnswerStatus, string>> = {
  answered: "Answered",
  refused: "Declined",
  incomplete: "Incomplete",
};

/** A conversation holds at most this many questions; then the asker starts a new one. */
export const ASSISTANT_MAX_QUESTIONS_PER_CONVERSATION = 30;

/** The tools an actor with these permissions gets. */
export function assistantToolsFor(permissions: ReadonlySet<string>): AssistantTool[] {
  return ASSISTANT_TOOLS.filter((tool) => permissions.has(ASSISTANT_TOOL_INFO[tool].permission));
}

/**
 * The source keys an answer cites, in order of first mention, e.g. "Open at 8 [S1], close at 10
 * [S1][S2]" gives S1, S2.
 */
export function citedSourceKeys(text: string): string[] {
  const keys = text
    .split(CITATION_OPEN)
    .slice(1)
    .filter((part) => part.includes("]"))
    .map((part) => part.slice(0, part.indexOf("]")))
    .filter(
      (digits) => digits.length > 0 && [...digits].every((char) => char >= "0" && char <= "9"),
    )
    .map((digits) => `S${digits}`);
  return [...new Set(keys)];
}
