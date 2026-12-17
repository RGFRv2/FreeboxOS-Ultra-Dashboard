import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatConnectionLabel } from '../connectionLabel.js';

describe('formatConnectionLabel', () => {
  it('writes the link type and medium the usual way', () => {
    assert.equal(formatConnectionLabel('ethernet', 'ftth'), 'Ethernet FTTH');
    assert.equal(formatConnectionLabel('rfc2684', 'xdsl'), 'RFC 2684 xDSL');
    assert.equal(formatConnectionLabel('ethernet', 'backup_4g'), 'Ethernet 4G de secours');
  });

  it('keeps unknown values and copes with missing ones', () => {
    assert.equal(formatConnectionLabel('other', 'vdsl'), 'other VDSL');
    assert.equal(formatConnectionLabel('ethernet', ''), 'Ethernet');
    assert.equal(formatConnectionLabel(undefined, null), '--');
  });
});
