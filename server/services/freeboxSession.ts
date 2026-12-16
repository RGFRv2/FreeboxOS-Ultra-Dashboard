import { freeboxApi } from './freeboxApi.js';
import { modelDetection } from './modelDetection.js';
import { connectionWebSocket } from './connectionWebSocket.js';
import { freeboxNativeWebSocket } from './freeboxNativeWebSocket.js';

export class SessionSupersededError extends Error {}

/**
 * Opens a Freebox session and starts what depends on it. Shared by the login
 * route and the outage monitor, which reopens the session on its own after
 * the box restarts.
 *
 * `stillWanted` is checked once the box has answered: a logout or a token
 * reset that happened during the login closes the new session at once,
 * before any WebSocket service starts.
 */
export async function openFreeboxSession(stillWanted: () => boolean = () => true) {
  const session = await freeboxApi.login();
  if (!stillWanted() || !freeboxApi.isRegistered()) {
    await freeboxApi.logout();
    throw new SessionSupersededError('Session no longer wanted');
  }
  const capabilities = await modelDetection.detectModel();
  connectionWebSocket.onLogin();
  freeboxNativeWebSocket.onLogin(); // Native Freebox WebSocket (API v8+)
  return { permissions: session.permissions, capabilities };
}
