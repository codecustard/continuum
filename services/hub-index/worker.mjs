// The hub index as a Cloudflare Worker: D1 for storage, a Cron Trigger for the background reads.
// Setup: DEPLOY.md.
import { configFrom } from './config.mjs';
import { d1Store } from './store-d1.mjs';
import { makeApp } from './app.mjs';

const appFor = (env) => makeApp({ store: d1Store(env.DB), cfg: configFrom(env) });
export default {
  async fetch(req, env) { return appFor(env).handle(req, req.headers.get('cf-connecting-ip') ?? 'unknown'); },
  async scheduled(_event, env, ctx) { ctx.waitUntil(appFor(env).cron()); },
};
