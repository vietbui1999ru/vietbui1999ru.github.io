import type { ZodTypeAny } from "astro/zod";

/** `body` marks a block that renders the note's Markdown body. */
export type BlockDef<C> = { component: C; props: ZodTypeAny; body?: boolean };

export type ResolvedBlock<C> = {
  id: string;
  component: C;
  props: Record<string, unknown>;
};

/**
 * Turns a note's `blocks:` list into components and validated props, in order.
 * Throws with the note path and the offending block or field, so a bad vault
 * edit fails the build with a pointer to the note. A repeated block, or a second
 * block that renders the body, also throws: the page would show its content twice.
 */
export function resolveBlocks<C>(
  note: string,
  blocks: unknown[],
  registry: Record<string, BlockDef<C>>,
): ResolvedBlock<C>[] {
  const seen = new Set<string>();
  let bodyBlock: string | undefined;
  return blocks.map((raw, index) => {
    const { block, ...rest } = raw as { block?: unknown } & Record<string, unknown>;
    const id = typeof block === "string" ? block : "";
    if (!Object.hasOwn(registry, id)) {
      const known = Object.keys(registry).join(", ");
      throw new Error(
        `${note}: unknown block "${String(block)}" at blocks[${index}]. Known blocks: ${known}`,
      );
    }
    if (seen.has(id)) throw new Error(`${note}: block "${id}" is listed more than once`);
    seen.add(id);
    const def = registry[id];
    if (def.body) {
      if (bodyBlock) {
        throw new Error(
          `${note}: blocks "${bodyBlock}" and "${id}" both render the note body; list only one`,
        );
      }
      bodyBlock = id;
    }
    const parsed = def.props.safeParse(rest);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const unknownKeys = (issue as { keys?: string[] }).keys;
      const field = issue.path.join(".") || unknownKeys?.join(", ") || "(block)";
      throw new Error(`${note}: block "${id}" field "${field}": ${issue.message}`);
    }
    return { id, component: def.component, props: parsed.data as Record<string, unknown> };
  });
}
