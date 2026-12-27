import { AsyncLocalStorage } from "node:async_hooks";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { Check } from "typebox/value";
import { ASTRA, buildModelKey, type ThinkingPreference } from "./index.js";

const CODEX_CHANNEL = "pi-codex-persistent:v1";
const Selection = Type.Object({ protocol: Type.Literal(1), sessionId: Type.String(), enabled: Type.Boolean() });
const Changed = Type.Object({ protocol: Type.Literal(1), action: Type.Literal("changed") });
const Request = Type.Function([Type.Unknown()], Type.Void());

function isAstra(ctx: ExtensionContext): boolean {
  return !!ctx.model && buildModelKey(ctx.model.provider, ctx.model.id) === ASTRA;
}

function selected(ctx: ExtensionContext): boolean {
  const branch = ctx.sessionManager.getBranch();
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (entry.type !== "custom" || entry.customType !== "codex-persistent") continue;
    const data: unknown = entry.data;
    return Check(Selection, data) && data.sessionId === ctx.sessionManager.getSessionId() && data.enabled;
  }
  return false;
}

export function registerAstraThinking(
  pi: ExtensionAPI,
  ctx: ExtensionContext,
  remember: (preference: ThinkingPreference) => void,
) {
  // Pi dispatches thinking_level_select asynchronously, including for temporary template settings.
  const temporary = new AsyncLocalStorage<boolean>();
  const hasCommand = pi.getCommands().some(c => c.source === "extension" && c.name === "persistent");

  function setPersistent(enabled: boolean) {
    if (!hasCommand) return;
    if (enabled) {
      const probe = { protocol: 1, action: "native", ctx, native: false };
      pi.events.emit(CODEX_CHANNEL, probe);
      if (!isAstra(ctx) || !probe.native) return;
    }
    if (selected(ctx) === enabled) return;
    if (!ctx.isIdle()) throw new Error("Stop the current turn before changing Persistent mode.");
    pi.sendUserMessage(enabled ? "/persistent on" : "/persistent off", { expandPromptTemplates: true });
    if (selected(ctx) !== enabled) throw new Error("Codex did not apply the requested Persistent mode.");
  }

  // Other extensions wrap temporary thinking changes in this scope so they are not saved as preferences.
  const scope = (change: () => void) => temporary.run(true, change);
  const disconnect = pi.events.on("pi-model-sort:temporary", request => {
    if (Check(Request, request)) request(scope);
  });
  const unsubscribe = pi.events.on(CODEX_CHANNEL, event => {
    if (!Check(Changed, event)) return;
    if (isAstra(ctx) && !temporary.getStore()) remember(selected(ctx) ? "persistent" : pi.getThinkingLevel());
  });
  return {
    hasCommand,
    get temporary() { return !!temporary.getStore(); },
    get active() { return hasCommand && selected(ctx); },
    restore(enabled: boolean) {
      temporary.run(true, () => setPersistent(enabled));
    },
    dispose() {
      disconnect();
      unsubscribe();
    },
  };
}
