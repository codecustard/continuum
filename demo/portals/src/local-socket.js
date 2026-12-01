// A WebSocket-shaped connection to the in-browser relay (local-relay-worker.js), so PortalSession
// works unchanged on a static site: tabs and engines on this device meet with no server.

export const localRelaySupported = () => typeof SharedWorker !== 'undefined';

export function makeLocalSocket(workerUrl) {
  return class LocalSocket {
    constructor() {
      this.readyState = 0;
      const w = new SharedWorker(workerUrl, { name: 'continuum-local-relay' });
      this.port = w.port;
      this.port.onmessage = (ev) => this.onmessage?.({ data: ev.data });
      this.port.start();
      addEventListener('pagehide', () => this.close());
      queueMicrotask(() => { this.readyState = 1; this.onopen?.(); });
    }
    send(s) { this.port.postMessage(s); }
    close() {
      if (this.readyState === 3) return;
      this.port.postMessage('__close');
      this.readyState = 3;
      this.onclose?.();
    }
  };
}
