import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  connectionLogStyle,
  formatConnectionLogMessage,
  latestConnectionLogs
} from '../connectionLog.js';

// Shapes seen on a Freebox Pop: no `msg`, `link` entries carry the line
// rates, `conn` entries name the connection.
const linkUp = { id: 3, date: 1_700_000_100, type: 'link', state: 'up', link: 'ftth', bw_down: 8_000_000_000, bw_up: 700_000_000 };
const linkDown = { id: 1, date: 1_700_000_000, type: 'link', state: 'down', link: 'ftth', bw_down: 0, bw_up: 0 };
const linkTraining = { id: 2, date: 1_700_000_050, type: 'link', state: 'training', link: 'ftth', bw_down: 0, bw_up: 0 };
const connUp = { id: 4, date: 1_700_000_100, type: 'conn', state: 'up', conn: 'ftth_pub' };
const connDown = { id: 5, date: 1_700_000_200, type: 'conn', state: 'down', conn: 'ftth_pub' };

describe('formatConnectionLogMessage', () => {
  it('describes link entries, with the rates when the link comes up', () => {
    assert.equal(formatConnectionLogMessage(linkUp), 'Lien FTTH monté (8 Gb/s ↓ / 700 Mb/s ↑)');
    assert.equal(formatConnectionLogMessage(linkDown), 'Lien FTTH coupé');
    assert.equal(formatConnectionLogMessage(linkTraining), 'Lien FTTH en synchronisation');
  });

  it('describes connection entries', () => {
    assert.equal(formatConnectionLogMessage(connUp), 'Connexion Internet établie');
    assert.equal(formatConnectionLogMessage(connDown), 'Connexion Internet perdue');
  });

  it('keeps a message sent by the box, and falls back for unknown entries', () => {
    assert.equal(formatConnectionLogMessage({ date: 1, type: 'link', msg: 'Texte de la box' }), 'Texte de la box');
    assert.equal(formatConnectionLogMessage({ date: 1, type: 'link', state: 'other', link: 'xdsl' }), 'Lien XDSL');
    assert.equal(formatConnectionLogMessage({ date: 1, type: 'other' }), 'Événement réseau');
  });
});

describe('connectionLogStyle', () => {
  it('marks drops as warnings and recoveries as successes', () => {
    assert.deepEqual(connectionLogStyle(linkDown), { type: 'warning', icon: 'wifi-off' });
    assert.deepEqual(connectionLogStyle(connDown), { type: 'warning', icon: 'wifi-off' });
    assert.deepEqual(connectionLogStyle(linkUp), { type: 'success' });
    assert.deepEqual(connectionLogStyle(linkTraining), { type: 'info', icon: 'refresh' });
  });

  it('keeps the older type-only entries working', () => {
    assert.deepEqual(connectionLogStyle({ date: 1, type: 'error' }), { type: 'error' });
    assert.deepEqual(connectionLogStyle({ date: 1, type: 'down' }), { type: 'warning', icon: 'wifi-off' });
  });
});

describe('latestConnectionLogs', () => {
  it('keeps the most recent entries, newest first, without touching the input', () => {
    const logs = [linkDown, linkTraining, linkUp, connUp, connDown];
    assert.deepEqual(latestConnectionLogs(logs, 2).map((l) => l.id), [5, 3]);
    assert.deepEqual(logs.map((l) => l.id), [1, 2, 3, 4, 5]);
  });
});
