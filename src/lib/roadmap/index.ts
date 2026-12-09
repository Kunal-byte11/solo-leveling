import aiJson from "@/data/roadmaps/ai.json";
import dsaJson from "@/data/roadmaps/dsa.json";
import { roadmapSchema, type Roadmap } from "./schema";

// Parsed once at load. A malformed roadmap file fails loudly here and in tests.
export const DSA_ROADMAP: Roadmap = roadmapSchema.parse(dsaJson);
export const AI_ROADMAP: Roadmap = roadmapSchema.parse(aiJson);

export * from "./pick";
export * from "./schema";
export * from "./video";
