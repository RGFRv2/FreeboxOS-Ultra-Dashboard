import test from 'node:test';
import assert from 'node:assert/strict';
import { freeboxHttp, isSecureFreeboxUrl } from '../freeboxTls.js';

test('only HTTPS Freebox URLs may carry the session token', () => {
  assert.equal(isSecureFreeboxUrl('https://mafreebox.freebox.fr'), true);
  assert.equal(isSecureFreeboxUrl('https://192.168.1.254/api/v8/system/'), true);
  assert.equal(isSecureFreeboxUrl('http://192.168.1.254'), false);
  assert.equal(isSecureFreeboxUrl('HTTP://mafreebox.freebox.fr'), false);
  assert.equal(isSecureFreeboxUrl('ftp://mafreebox.freebox.fr'), false);
  assert.equal(isSecureFreeboxUrl('not a url'), false);
});

test('freeboxHttp.fetch refuses plain HTTP before any network access', async () => {
  await assert.rejects(
    freeboxHttp.fetch('http://192.0.2.1/api/v8/system/', { headers: { 'X-Fbx-App-Auth': 'secret' } }),
    { code: 'INSECURE_FREEBOX_URL' }
  );
});
