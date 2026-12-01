// TEST ONLY. A wallet-standard Sui wallet backed by a throwaway testnet key, so the
// "put on testnet" flow can be exercised headlessly. The key comes from window.__FAKE_WALLET_KEY.
// Never load this in a real page.
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { SuiGraphQLClient } from '@mysten/sui/graphql';
import { Transaction } from '@mysten/sui/transactions';
import { registerWallet } from '@mysten/wallet-standard';

const kp = Ed25519Keypair.fromSecretKey(window.__FAKE_WALLET_KEY);
const client = new SuiGraphQLClient({ url: 'https://graphql.testnet.sui.io/graphql', network: 'testnet' });
const account = { address: kp.toSuiAddress(), publicKey: kp.getPublicKey().toRawBytes(), chains: ['sui:testnet'], features: ['sui:signAndExecuteTransaction'] };

registerWallet({
  version: '1.0.0',
  name: 'Test wallet (throwaway key)',
  icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
  chains: ['sui:testnet'],
  accounts: [account],
  features: {
    'standard:connect': { version: '1.0.0', connect: async () => ({ accounts: [account] }) },
    'standard:events': { version: '1.0.0', on: () => () => {} },
    'sui:signAndExecuteTransaction': {
      version: '2.0.0',
      signAndExecuteTransaction: async ({ transaction }) => {
        const tx = Transaction.from(await transaction.toJSON());
        tx.setSenderIfNotSet(account.address);
        const r = await client.signAndExecuteTransaction({ signer: kp, transaction: tx, include: { effects: true } });
        const t = r.Transaction ?? r.FailedTransaction;
        await client.waitForTransaction({ digest: t.digest });
        return { digest: t.digest, bytes: '', signature: '', effects: '' };
      },
    },
  },
});
window.__fakeWalletReady = true;
