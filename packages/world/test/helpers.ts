import { readFileSync, readdirSync } from 'node:fs';
export const load = (rel: string) => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
export const list = (dir: string) => readdirSync(new URL(`../${dir}`, import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => `${dir}/${f}`);
export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));
