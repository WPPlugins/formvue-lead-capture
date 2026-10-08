import type { FormEmbedConfig, FormEmbedField, FormEmbedNavigation, FormEmbedScreen } from "./types.js";

/**
 * Form branching for the embed.
 *
 * Graph forms route visitors by their answers: "I'm a DIY" leads to "I need
 * help measuring", other answers skip it. The embed shows its fields all at
 * once, so instead of navigating it walks the form's graph from the entry
 * screen with the answers given so far and shows only the fields whose screen
 * the walk reaches. Mirrors the widget's `getNextScreen` in formvu-web
 * (`src/shared/widget/utils/graph-navigation.ts`) and its condition evaluator
 * (`src/lib/graph/graph-utils.ts`) — keep them in sync.
 *
 * Screens the embed doesn't show are walked through too: their questions are
 * unanswered, so their conditional edges fail and the walk takes the default.
 * A branch screen picked without the question that leads to it is therefore
 * never reached — the form author has to include that question.
 */

type Answers = Record<string, unknown>;

interface ConditionLeaf {
  path?: unknown;
  operator?: unknown;
  value?: unknown;
}

interface ConditionGroup {
  all?: unknown[];
  any?: unknown[];
}

function resolvePath(data: Answers, path: unknown): unknown {
  if (typeof path !== "string") return undefined;
  const clean = path.startsWith("$.") ? path.substring(2) : path;
  return clean
    .split(".")
    .reduce<unknown>(
      (obj, key) => (obj !== null && obj !== undefined ? (obj as Answers)[key] : undefined),
      data,
    );
}

function evaluateLeaf(leaf: ConditionLeaf, answers: Answers): boolean {
  if (typeof leaf.path !== "string" || typeof leaf.operator !== "string") return false;

  const value = resolvePath(answers, leaf.path);
  if (value === undefined) return false;

  switch (leaf.operator) {
    case "equal":
      return value === leaf.value;
    case "notEqual":
      return value !== leaf.value;
    case "in":
      return Array.isArray(leaf.value) && leaf.value.includes(value);
    case "notIn":
      return Array.isArray(leaf.value) && !leaf.value.includes(value);
    case "greaterThan":
      return typeof value === "number" && value > (leaf.value as number);
    case "greaterThanInclusive":
      return typeof value === "number" && value >= (leaf.value as number);
    case "lessThan":
      return typeof value === "number" && value < (leaf.value as number);
    case "lessThanInclusive":
      return typeof value === "number" && value <= (leaf.value as number);
    case "contains":
      return Array.isArray(value) && value.includes(leaf.value);
    case "doesNotContain":
      return Array.isArray(value) && !value.includes(leaf.value);
    default:
      return false;
  }
}

/** json-rules-engine `all`/`any` condition. Never throws — a malformed condition doesn't match. */
export function evaluateCondition(condition: unknown, answers: Answers): boolean {
  if (condition === null || typeof condition !== "object" || Array.isArray(condition)) return false;

  const group = condition as ConditionGroup;
  if ("all" in group || "any" in group) {
    const all = Array.isArray(group.all) ? group.all.every((c) => evaluateCondition(c, answers)) : true;
    const any = Array.isArray(group.any) ? group.any.some((c) => evaluateCondition(c, answers)) : true;
    return all && any;
  }

  return evaluateLeaf(condition as ConditionLeaf, answers);
}

function nextScreenId(screenId: string, navigation: FormEmbedNavigation, answers: Answers): string | null {
  const outgoing = navigation.edges
    .filter((e) => e.sourceScreenId === screenId && e.label !== "skip")
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));

  let fallback: string | null = null;
  for (const edge of outgoing) {
    if (!edge.condition) {
      fallback ??= edge.targetScreenId;
    } else if (evaluateCondition(edge.condition, answers)) {
      return edge.targetScreenId;
    }
  }
  return fallback;
}

/** Ids of the screens a visitor with these answers would pass through. */
export function reachableScreenIds(navigation: FormEmbedNavigation, answers: Answers): Set<string> {
  const reached = new Set<string>();
  let current: string | null = navigation.entryScreenId;
  // The visited check doubles as the cycle guard: a loop back can't add screens.
  while (current && !reached.has(current)) {
    reached.add(current);
    current = nextScreenId(current, navigation, answers);
  }
  return reached;
}

/**
 * Answers as the widget would hold them: blank inputs are unanswered (an empty
 * string would satisfy `notEqual`) and number inputs are numbers.
 */
function toAnswers(values: Answers, fields: FormEmbedField[], prefill: Record<string, string>): Answers {
  const answers: Answers = { ...prefill };
  for (const field of fields) {
    const value = values[field.name];
    if (value !== "" && value !== undefined && value !== null) answers[field.name] = value;
    // Prefill arrives as strings too, so this covers both sources.
    const answer = answers[field.name];
    if (field.type === "number" && typeof answer === "string" && answer.trim() !== "") {
      const number = Number(answer);
      if (!Number.isNaN(number)) answers[field.name] = number;
    }
  }
  return answers;
}

/**
 * The builder preview splits a multi-question screen into one entry per field,
 * with ids `${screenId}:${index}`. Edges reference the screen itself.
 */
function graphScreenId(screen: FormEmbedScreen): string {
  return screen.id.split(":")[0];
}

/**
 * Names of the fields to show for the current answers. Every field shows for a
 * linear form. The phone field always shows: the submission can't go out
 * without it, whatever the graph says.
 */
export function visibleFieldNames(
  embedConfig: FormEmbedConfig,
  values: Answers,
  prefill: Record<string, string> = {},
): Set<string> {
  const { screens, navigation } = embedConfig;
  const fields = screens.map((s) => s.config.field);
  if (!navigation) return new Set(fields.map((f) => f.name));

  const reached = reachableScreenIds(navigation, toAnswers(values, fields, prefill));
  return new Set(
    screens
      .filter((s) => s.config.field.type === "phone" || reached.has(graphScreenId(s)))
      .map((s) => s.config.field.name),
  );
}
