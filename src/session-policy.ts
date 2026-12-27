// Model history is an interactive preference, not authority over worker runs.
export const isInteractiveModelSession = (mode: string | undefined, parentRun?: string): boolean =>
  mode === "tui" && !parentRun;

const SELECTION_FLAGS = new Set([
  "--model", "--provider", "--models", "--thinking",
  "--session", "--resume", "-r", "--continue", "-c", "--fork",
]);

export function shouldRestoreAstra(reason: string, argv: readonly string[]): boolean {
  if (reason !== "startup" && reason !== "new") return false;
  for (const [index, arg] of argv.entries()) {
    if (arg === "--") break;
    const [flag] = arg.split("=", 1);
    if (flag === "--model") {
      const model = arg === flag ? argv.at(index + 1) : arg;
      if (model?.includes(":")) return false;
    } else if (flag !== "--provider" && SELECTION_FLAGS.has(flag)) return false;
  }
  return true;
}

export const shouldSelectMru = (
  mode: string | undefined,
  reason: string,
  argv: readonly string[],
  parentRun?: string,
): boolean => {
  if (!isInteractiveModelSession(mode, parentRun)) return false;
  if (reason !== "startup" && reason !== "new") return false;
  // Pi does not expose initial model provenance on ExtensionContext. Respect
  // explicit CLI selection/restoration, including --flag=value spellings.
  for (const arg of argv) {
    if (arg === "--") break;
    if (SELECTION_FLAGS.has(arg.split("=", 1)[0]!)) return false;
  }
  return true;
};
