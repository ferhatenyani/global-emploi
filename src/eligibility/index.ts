/**
 * Candidate-eligibility model — barrel.
 *
 *   vocab.ts     controlled vocabulary + label→token dictionary (classifyLabels)
 *   build.ts     buildRemoteBoardEligibility — normalizer-facing helper
 *   evaluate.ts  evaluateEligibility — the decision rule + Audience + default
 *
 * See ARCHITECTURE.md §"Candidate eligibility" for the model and SQL mirror.
 */
export {
  REGION_TOKENS,
  RegionTokenSchema,
  foldLabel,
  classifyLabels,
  type RegionToken,
  type ClassifiedLabels,
} from './vocab';
export { buildRemoteBoardEligibility } from './build';
export {
  evaluateEligibility,
  UNKNOWN_ELIGIBILITY,
  type Audience,
  type EligibilityVerdict,
} from './evaluate';
