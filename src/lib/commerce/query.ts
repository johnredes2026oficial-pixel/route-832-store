export type Q = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
