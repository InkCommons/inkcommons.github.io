export type Strategy = "random" | "balanced" | "coverage" | "progressive" | "adversarial";
export type Domain = "mathematics" | "scientific" | "engineering" | "physics" | "natural-language";
export type Config = Partial<{
    version: "icg/1";
    seed: string;
    strategy: Strategy;
    domain: Domain;
    engine: "probabilistic-grammar" | "constraint-based";
    mode: "expression" | "open" | "identity" | "evaluated" | "model";
    notation: "stacked" | "inline";
    topic: string;
    language: "fr" | "en";
    count: number;
    level: number;
    per_band: number;
    nodes: number;
    depth: number;
    width: number;
    digits: number;
    exponent: number;
    pool: number;
    attempts: number;
    pattern_cap: number;
    families: Weights;
    weights: Weights;
    goals: Weights;
}>;
type Weights = Record<string, number>;
export interface Reference {
    id: string;
    position: number;
    family: string;
    explanation: string;
    config: Required<Config>;
    target_band: number;
    gained: string[];
    presentation_key: string;
    pair: null | {
        class: string;
        id: string;
        order: number;
        path: string;
    };
    prompt: {
        ast: unknown;
        kind: string;
        evidence: unknown;
        rules: string[];
    };
    view: {
        latex: string;
        mathml: string;
        plain: string;
        assumptions: string[];
        features: string[];
        band: number;
        score: number;
        nodes: number;
        depth: number;
        spatial: number;
        width: number;
        fractions: number;
        scripts: number;
        bounds: number;
        structural_key: string;
        pattern_key: string;
    };
}
export interface Batch {
    records: Reference[];
    report: {
        requested: number;
        accepted: number;
        records: number;
        distinct_patterns: number;
        attempts: number;
        observed: Weights;
        allocations: Weights;
        rejected: Weights;
        exhaustion: string | null;
        reason_by_family: Record<string, string>;
        coverage: Record<"covered" | "pending" | "unreachable" | "unresolved", string[]>;
    };
}
export declare class Generators {
    private worker?;
    private reject?;
    cancel(): void;
    private request;
    generate(config: Config, progress?: (n: number) => void): Promise<Batch>;
    replay(lines: string): Promise<Reference[]>;
    validate(lines: string): Promise<boolean>;
    /** A verified single layout or a ZIP with one layout per selected record. */
    exportSymLG(records: Reference[]): Promise<{
        name: string;
        bytes: Uint8Array<ArrayBuffer>;
    }>;
    export(records: Reference[]): string;
}
export declare function attachReference(xml: string, r: Reference): string;
/** Optional text-only selector. Pass an already installed on-device runtime.
 * It can select an existing reference, never introduce unverified content. */
export interface LocalLanguageModel {
    availability(): Promise<string>;
    create(): Promise<{
        prompt(input: string, options?: {
            signal?: AbortSignal;
        }): Promise<string>;
        destroy(): void;
    }>;
}
export declare function chooseTextLocally(records: Reference[], local: LocalLanguageModel, signal?: AbortSignal): Promise<Reference>;
export {};
