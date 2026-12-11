import type { Bisect, FailureSignature, Intake, Reduction, Verdict } from "./schemas.ts";

export interface BriefInputs {
  intake: Intake;
  signature: FailureSignature;
  reduction: Reduction;
  reproducer: string;
  bisect: Bisect;
  verdict: Verdict;
  /** 2-3 sentences from the LLM. The only free text; it must not contain numbers that matter. */
  summary: string;
}

/**
 * FR-07: render the 4-block Maintainer Brief (What fails / Minimal repro / Where it started / How sure).
 * Every number is copied from the inputs. Includes the reproducer sha256 that guard checks (FR-08).
 */
export function renderBrief(_inputs: BriefInputs): string {
  throw new Error("not implemented: FR-07");
}
