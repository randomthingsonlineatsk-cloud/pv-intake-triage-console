import { v } from "convex/values"

// Validators shared by the schema and the endpoints for the case-handling fields
// (see convex/caseRules.ts for the rules behind them). Every case field is
// optional so reports created before they existed stay valid.

export const sourceValidator = v.union(v.literal("spontaneous"), v.literal("study"), v.literal("solicited"), v.literal("literature"))
export const sexValidator = v.union(v.literal("male"), v.literal("female"), v.literal("unknown"))
export const seriousnessValidator = v.union(
  v.literal("death"),
  v.literal("life_threatening"),
  v.literal("hospitalization"),
  v.literal("disability"),
  v.literal("congenital_anomaly"),
  v.literal("other_medically_important"),
)
export const whoUmcValidator = v.union(
  v.literal("certain"),
  v.literal("probable"),
  v.literal("possible"),
  v.literal("unlikely"),
  v.literal("conditional"),
  v.literal("unassessable"),
)
export const reviewStageValidator = v.union(v.literal("entered"), v.literal("medical_review"), v.literal("locked"))
export const deadlineValidator = v.object({ authority: v.string(), rule: v.string(), days: v.number(), from: v.string(), due: v.string() })
export const validityValidator = v.object({ valid: v.boolean(), missing: v.array(v.string()), specialOnly: v.boolean() })

export const caseFields = {
  source: v.optional(sourceValidator),
  studyId: v.optional(v.string()),
  specialSituations: v.optional(v.array(v.string())),
  patientInitials: v.optional(v.string()),
  /** Day 0: when the company first had the minimum information (yyyy-mm-dd). */
  awareDate: v.optional(v.string()),
  validity: v.optional(validityValidator),
  deadlines: v.optional(v.array(deadlineValidator)),
  suspectedWhy: v.optional(v.string()),
  companyCausality: v.optional(whoUmcValidator),
  reviewStage: v.optional(reviewStageValidator),
  processedBy: v.optional(v.string()),
  reviewedBy: v.optional(v.string()),
  reviewComment: v.optional(v.string()),
  version: v.optional(v.number()),
  /** Coded with the Study Medical Dictionary (convex/smd.ts). */
  eventPt: v.optional(v.string()),
  eventSoc: v.optional(v.string()),
}

export const changeValidator = v.object({ field: v.string(), from: v.string(), to: v.string() })
