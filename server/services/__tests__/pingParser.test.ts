import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parsePingOutput } from '../pingParser.js';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} ≈ ${expected}`);

describe('parsePingOutput', () => {
  it('reads busybox output (Docker image), computing the jitter from the reply times', () => {
    // Captured in the container
    const out = `PING 8.8.8.8 (8.8.8.8): 56 data bytes
64 bytes from 8.8.8.8: seq=0 ttl=42 time=8.334 ms
64 bytes from 8.8.8.8: seq=1 ttl=42 time=8.676 ms
64 bytes from 8.8.8.8: seq=2 ttl=42 time=8.082 ms

--- 8.8.8.8 ping statistics ---
3 packets transmitted, 3 packets received, 0% packet loss
round-trip min/avg/max = 8.082/8.364/8.676 ms
`;
    const s = parsePingOutput(out);
    near(s.avg, 8.364);
    near(s.mdev, 0.2435);
    assert.equal(s.loss, 0);
  });

  it('reads iputils output', () => {
    const out = `10 packets transmitted, 9 received, 10% packet loss, time 9012ms
rtt min/avg/max/mdev = 7.123/8.456/9.789/0.654 ms`;
    assert.deepEqual(parsePingOutput(out), { avg: 8.456, mdev: 0.654, loss: 10 });
  });

  it('reads macOS output', () => {
    const out = `5 packets transmitted, 5 packets received, 0.0% packet loss
round-trip min/avg/max/stddev = 7.1/8.2/9.3/0.5 ms`;
    assert.deepEqual(parsePingOutput(out), { avg: 8.2, mdev: 0.5, loss: 0 });
  });

  it('reports a total loss when nothing came back', () => {
    const out = `--- 10.0.0.1 ping statistics ---
3 packets transmitted, 0 packets received, 100% packet loss
`;
    assert.deepEqual(parsePingOutput(out), { avg: 0, mdev: 0, loss: 100 });
  });

  it('reads French Windows output', () => {
    const out = `Réponse de 8.8.8.8 : octets=32 temps=8 ms TTL=117
Réponse de 8.8.8.8 : octets=32 temps=10 ms TTL=117
Paquets : envoyés = 2, reçus = 2, perdus = 0 (0% perte),
Minimum = 8ms, Maximum = 10ms, Moyenne = 9ms`;
    assert.deepEqual(parsePingOutput(out, true), { avg: 9, mdev: 1, loss: 0 });
  });
});
