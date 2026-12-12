import template from "../agent/nutshell.agent.json";

// Offline design only. Gate 1 blocks registration of the loopback guard.
export async function fullAgentPayload(model: string) {
  if (!/^[^/\s]+\/[^/\s][^\s]*$/.test(model)) throw new Error("Expected provider/model");
  const instructions = await Bun.file(new URL("../agent/instructions.md", import.meta.url)).text();
  if (!instructions.trim()) throw new Error("Missing agent instructions");
  return {
    ...template,
    manifest: { ...template.manifest, model: { type: "fixed", name: model }, instructions },
  };
}

if (import.meta.main) console.log(JSON.stringify(await fullAgentPayload(Bun.argv[2] ?? ""), null, 2));
