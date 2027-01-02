// nsfwjs 4.4.0 ships no TypeScript declarations. Minimal ambient types for
// the two entry points the gallery image guard lazy-loads (see
// src/lib/image-guard.ts); shapes mirror dist/esm/core.js and
// dist/esm/models/mobilenet_v2.js.
declare module "nsfwjs/core" {
  export interface NsfwModelDefinition {
    name: string;
    numOfWeightBundles: number;
    modelJson: unknown;
    weightBundles: unknown;
  }
  export interface NsfwClassifier {
    classify: (
      img: HTMLCanvasElement,
      topk?: number,
    ) => Promise<Array<{ className: string; probability: number }>>;
  }
  export function load(
    modelName: string,
    options?: { modelDefinitions?: NsfwModelDefinition[] },
  ): Promise<NsfwClassifier>;
}

declare module "nsfwjs/models/mobilenet_v2" {
  import type { NsfwModelDefinition } from "nsfwjs/core";
  export const MobileNetV2Model: NsfwModelDefinition;
}
