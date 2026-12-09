// Fetching and publishing records, as pure steps: each helper builds the HTTP request or reads the answer,
// and the game's own HTTP code does the network. Same rules in every language (conformance section `store`).
// docs/content.md#assets (upload), #versions (supersedes), #keeping-content-alive (re-store); docs/world.md#big-worlds-chunks.
import { LIMITS } from './validate.ts';

export const STORE_DEFAULTS = {
  aggregator: 'https://aggregator.walrus-testnet.walrus.space',
  publisher: 'https://walrus-testnet-publisher.nodes.guru',
  graphql: 'https://graphql.testnet.sui.io/graphql',
  maxEpochs: 53, // testnet stores at most 53 epochs (days) ahead
  renewWithin: 7, // re-store when a blob ends within this many epochs
};
export type StoreConfig = Partial<typeof STORE_DEFAULTS>;
export interface HttpRequest { method: 'GET' | 'POST' | 'PUT'; url: string; body?: string; headers?: Record<string, string> }
type Err = { ok: false; error: string };

const WALRUS = /^walrus:([A-Za-z0-9_-]{43})$/;
const BLOB = /^[A-Za-z0-9_-]{43}$/;
const SUI = /^sui:(0x[0-9a-fA-F]{1,64})$/;
const HTTPS = /^https:\/\/[^\s#]+$/;

/** Is this a reference a reader can fetch: walrus:<blob id>, sui:<ContentRef id>, or https://…? */
export function isFetchableRef(ref: unknown): ref is string {
  return typeof ref === 'string' && ref.length <= LIMITS.ref && (WALRUS.test(ref) || SUI.test(ref) || HTTPS.test(ref));
}

/**
 * The first request for a reference. walrus: → GET the aggregator; https: → GET the URL; sui: → POST a GraphQL
 * query for the ContentRef, whose answer `suiBlob` turns into a walrus: reference (a second request).
 */
export function refRequest(ref: unknown, cfg: StoreConfig = {}): ({ ok: true; step: 'record' | 'content-ref' } & HttpRequest) | Err {
  const o = { ...STORE_DEFAULTS, ...cfg };
  if (!isFetchableRef(ref)) return { ok: false, error: 'not a fetchable reference (walrus:, sui: or https://)' };
  const w = WALRUS.exec(ref);
  if (w) return { ok: true, step: 'record', method: 'GET', url: `${o.aggregator}/v1/blobs/${w[1]}` };
  const s = SUI.exec(ref);
  if (s) {
    const query = `{ object(address: "${s[1]}") { asMoveObject { contents { json } } } }`;
    return { ok: true, step: 'content-ref', method: 'POST', url: o.graphql, body: JSON.stringify({ query }), headers: { 'content-type': 'application/json' } };
  }
  return { ok: true, step: 'record', method: 'GET', url: ref };
}

/** Read a ContentRef's GraphQL answer: the walrus: reference of the record it points at. */
export function suiBlob(answer: string): { ok: true; ref: string } | Err {
  let j: any;
  try { j = JSON.parse(answer); } catch { return { ok: false, error: 'answer is not JSON' }; }
  const blob = j?.data?.object?.asMoveObject?.contents?.json?.blob_id;
  if (typeof blob !== 'string' || !BLOB.test(blob)) return { ok: false, error: 'not a ContentRef with a blob_id' };
  return { ok: true, ref: `walrus:${blob}` };
}

/** Check a fetched record's answer before parsing it: HTTP status and the 512 KB cap. */
export function recordAnswer(status: number, bytes: number): { ok: true } | Err {
  if (!(status >= 200 && status < 300)) return { ok: false, error: `HTTP ${status}` };
  if (bytes > LIMITS.bytes) return { ok: false, error: `over ${LIMITS.bytes} bytes` };
  return { ok: true };
}

/** The chunk records a world points at, in order: what to fetch (or skip, showing their doors closed). */
export function chunkRefs(world: any): { id: string; ref: string }[] {
  const out: { id: string; ref: string }[] = [];
  for (const c of Array.isArray(world?.body?.chunks) ? world.body.chunks : []) if (typeof c?.id === 'string' && isFetchableRef(c.ref)) out.push({ id: c.id, ref: c.ref });
  return out;
}

/** The upload request for one file (asset or record): PUT its bytes to the publisher. */
export function uploadRequest(epochs: number, cfg: StoreConfig = {}): ({ ok: true } & HttpRequest) | Err {
  const o = { ...STORE_DEFAULTS, ...cfg };
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > o.maxEpochs) return { ok: false, error: `epochs must be 1 to ${o.maxEpochs}` };
  return { ok: true, method: 'PUT', url: `${o.publisher}/v1/blobs?epochs=${epochs}` };
}

/** Read the publisher's answer: the blob's reference and when it ends. `fresh` is false when those bytes were already stored. */
export function uploadAnswer(status: number, answer: string): { ok: true; ref: string; blobId: string; endEpoch: number | null; fresh: boolean } | Err {
  if (!(status >= 200 && status < 300)) return { ok: false, error: `HTTP ${status}` };
  let j: any;
  try { j = JSON.parse(answer); } catch { return { ok: false, error: 'answer is not JSON' }; }
  const fresh = j?.newlyCreated?.blobObject;
  const blobId = fresh ? fresh.blobId : j?.alreadyCertified?.blobId;
  if (typeof blobId !== 'string' || !BLOB.test(blobId)) return { ok: false, error: 'no blob id in the answer' };
  const end = fresh ? fresh.storage?.endEpoch : j.alreadyCertified.endEpoch;
  return { ok: true, ref: `walrus:${blobId}`, blobId, endEpoch: Number.isInteger(end) ? end : null, fresh: !!fresh };
}

export interface StoredFile { sha256: string; ref: string; endEpoch: number | null }
export type PlanAction = 'upload' | 'renew' | 'keep';

/**
 * What to send when publishing again: per file (assets and records, each with the sha256 of its bytes),
 * `upload` if new or changed, `renew` if unchanged but its blob ends within `renewWithin` epochs of `epoch`
 * (or its end is unknown), else `keep`. Upload assets before the record that names them.
 */
export function publishPlan(files: { name: string; sha256: string }[], stored: Record<string, StoredFile>, epoch: number, cfg: StoreConfig = {}): { name: string; action: PlanAction }[] {
  const within = { ...STORE_DEFAULTS, ...cfg }.renewWithin;
  return files.map(({ name, sha256 }) => {
    const s = Object.prototype.hasOwnProperty.call(stored, name) ? stored[name] : undefined;
    if (!s || s.sha256 !== sha256) return { name, action: 'upload' as const };
    if (s.endEpoch === null || !Number.isInteger(s.endEpoch) || s.endEpoch - epoch <= within) return { name, action: 'renew' as const };
    return { name, action: 'keep' as const };
  });
}

/**
 * A new version of a record: the same `game`, `kind` and `id`, `origin.supersedes` set to the version it
 * replaces, `parent` kept. Checks the two records are the same thing (docs/content.md#versions).
 */
export function supersede(next: any, previous: any, previousRef: string): { ok: true; record: any } | Err {
  if (!isFetchableRef(previousRef)) return { ok: false, error: 'previous reference is not fetchable' };
  if (!next || typeof next !== 'object' || !previous || typeof previous !== 'object') return { ok: false, error: 'records must be objects' };
  for (const k of ['game', 'kind', 'id']) if (next[k] !== previous[k]) return { ok: false, error: `different ${k}: a new record, not a version` };
  const prevParent = previous.origin?.parent ?? null;
  const record = JSON.parse(JSON.stringify(next));
  if (!record.origin || typeof record.origin !== 'object') return { ok: false, error: 'record has no origin' };
  if ((record.origin.parent ?? null) !== prevParent) return { ok: false, error: 'parent changed: keep the same parent in every version' };
  record.origin.supersedes = previousRef;
  return { ok: true, record };
}

/** The sha256 a publish plan compares, as base64url (43 characters, no padding). */
export async function sha256b64url(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  let s = '';
  for (const b of d) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
