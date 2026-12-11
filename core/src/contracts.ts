/** Writes specs/001-nutshell/contracts/*.json from the zod schemas. Run: `bun run contracts`. */
import { z } from "zod";
import { contracts } from "./schemas.ts";

export const contractsDir = new URL("../../specs/001-nutshell/contracts/", import.meta.url);

export function renderContract(name: keyof typeof contracts): string {
  const schema = z.toJSONSchema(contracts[name], { target: "draft-2020-12" });
  return `${JSON.stringify({ $id: `nutshell/${name}.json`, title: name, ...schema }, null, 2)}\n`;
}

if (import.meta.main) {
  for (const name of Object.keys(contracts) as (keyof typeof contracts)[]) {
    await Bun.write(new URL(`${name}.json`, contractsDir), renderContract(name));
    console.log(`wrote contracts/${name}.json`);
  }
}
