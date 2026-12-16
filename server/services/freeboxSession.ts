import { freeboxApi } from './freeboxApi.js';
import { modelDetection } from './modelDetection.js';
import { connectionWebSocket } from './connectionWebSocket.js';
import { freeboxNativeWebSocket } from './freeboxNativeWebSocket.js';

/**
 * Opens a Freebox session and starts what depends on it. Shared by the login
 * route and the outage monitor, which reopens the session on its own after
 * the box restarts.
 */
export async function openFreeboxSession() {
  const session = await freeboxApi.login();
  const capabilities = await modelDetection.detectModel();
  connectionWebSocket.onLogin();
  freeboxNativeWebSocket.onLogin(); // Native Freebox WebSocket (API v8+)
  return { permissions: session.permissions, capabilities };
}
