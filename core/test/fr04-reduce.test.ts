import { describe, test } from "bun:test";

describe("FR-04 hybrid reduction", () => {
  test.todo(
    "FR-04: Given any reduction, When it finishes, Then reduction.json reports before/after lines, llm_candidates_tested <= 8, candidates_tested, rejected_for_slippage and minimality",
  );
  test.todo("FR-04: Given 2 consecutive LLM misses, When the semantic phase runs, Then it stops and ddmin starts");
  test.todo(
    "FR-04: Given ddmin finished within budget, When reported, Then minimality is locally-1-minimal and removing any single chunk loses the signature",
  );
  test.todo(
    "FR-04: Given the LLM proposes zero valid candidates, When reduction runs, Then ddmin still runs on the original input",
  );
});
