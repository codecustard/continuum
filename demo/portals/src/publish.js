// Put a take-out on Sui testnet, signed by the player's own wallet (Slush or any Sui wallet).
// The record goes to Walrus (public testnet publisher), then a ContentRef is made as a remix of the
// world's ContentRef with provenance::derive, so the credit to the world is verified on chain.
//
// Testnet only. The world's ContentRef comes from ?ref=sui:… or the default below.

import { Transaction } from '@mysten/sui/transactions';
import { getWallets } from '@mysten/wallet-standard';

export const TESTNET = {
  contentPackage: '0xceadf57865927408659b8e0acb543bda5f754e10a5a271c63b15af6a82641aa3',
  // Latest published version of each world (pond v2 adds the savanna portal; it's a derive-remix of v1).
  worlds: {
    'suikoi/world:the-pond': '0xbc52f1c7440d47a5a53e6add2e92fad875ad6defbe47607ada327e4621ae050b',
    'custard-savanna/world:the-savanna': '0x814bfea48fc6aba78e784d172495df3a669e738c4de5074b60771b712eb04037',
  },
  publisher: 'https://walrus-testnet-publisher.nodes.guru',
  graphql: 'https://graphql.testnet.sui.io/graphql',
};
export const txUrl = (d) => `https://suiscan.xyz/testnet/tx/${d}`;
export const objUrl = (id) => `https://suiscan.xyz/testnet/object/${id}`;

let wallet = null;
let account = null;

export function suiWallets() {
  return getWallets().get().filter((w) => w.features['sui:signAndExecuteTransaction'] && w.features['standard:connect']);
}

export async function connect() {
  const ws = suiWallets();
  if (!ws.length) throw new Error('No Sui wallet found. Install Slush (or another Sui wallet) and reload.');
  wallet = ws[0];
  const r = await wallet.features['standard:connect'].connect();
  account = (r.accounts ?? wallet.accounts)[0];
  if (!account) throw new Error('the wallet gave no account');
  return account.address;
}

async function putBlob(text) {
  const r = await fetch(`${TESTNET.publisher}/v1/blobs?epochs=53`, { method: 'PUT', body: text });
  const j = await r.json();
  const id = j.newlyCreated?.blobObject?.blobId ?? j.alreadyCertified?.blobId;
  if (!r.ok || !id) throw new Error(`Walrus publisher: ${j.error?.message ?? r.status}`);
  return id;
}

async function createdRef(digest) {
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(TESTNET.graphql, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: 'query($d: String!){ transaction(digest:$d){ effects{ objectChanges{ nodes{ address idCreated outputState{ asMoveObject{ contents{ type{ repr } } } } } } } } }', variables: { d: digest } }),
      });
      const nodes = (await r.json()).data?.transaction?.effects?.objectChanges?.nodes ?? [];
      const n = nodes.find((x) => x.idCreated && /::content_ref::ContentRef$/.test(x.outputState?.asMoveObject?.contents?.type?.repr ?? ''));
      if (n) return n.address;
    } catch { /* not indexed yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
}

/**
 * Publish a take-out. Returns { blobId, digest, contentRef, record }.
 * The published record credits the world by its ContentRef (derive.from = sui:<id>);
 * the author stays the player's pseudonymous handle, the wallet is the ContentRef's publisher.
 */
export async function publishTakeout(rec, { worldContentRef, onStatus = () => {} } = {}) {
  const worldRef = rec?.body?.derive?.from;
  const parent = worldContentRef ?? TESTNET.worlds[worldRef] ?? (worldRef?.startsWith('sui:') ? worldRef.slice(4) : null);
  if (!parent) throw new Error(`no ContentRef known for ${worldRef}`);
  if (!account) { onStatus('Connect your wallet…'); await connect(); }
  const published = JSON.parse(JSON.stringify(rec));
  published.body.derive.from = `sui:${parent}`;
  published.origin.parent = `sui:${parent}`;
  published.published = new Date().toISOString();
  onStatus('Saving the record to Walrus…');
  const blobId = await putBlob(JSON.stringify(published));
  onStatus('Approve it in your wallet…');
  const tx = new Transaction();
  tx.moveCall({
    target: `${TESTNET.contentPackage}::content_ref::remix`,
    typeArguments: [`${TESTNET.contentPackage}::content_ref::ContentRef`],
    arguments: [tx.object(parent), ...[published.game, published.kind, published.origin.author, published.name, blobId].map((s) => tx.pure.string(s))],
  });
  const res = await wallet.features['sui:signAndExecuteTransaction'].signAndExecuteTransaction({ transaction: tx, account, chain: 'sui:testnet' });
  onStatus('Waiting for Sui…');
  const contentRef = await createdRef(res.digest);
  return { blobId, digest: res.digest, contentRef, record: published };
}
