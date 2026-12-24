/**
 * NEON RUSH ARENA 2.0 — Real-Server Latency & Snapshot Benchmark
 * Usage: node scripts/net-benchmark.mjs https://your-deployed-arena-url
 */
import { io } from 'socket.io-client';
import { once } from 'node:events';

const TARGET = process.argv[2] || 'http://localhost:3000';
const PINGS = Number(process.argv[3] || 15);

async function main() {
  console.log(`Benchmarking ${TARGET} (${PINGS} RTT samples)...`);
  const t0 = performance.now();
  const res = await fetch(`${TARGET}/healthz`);
  const healthMs = Math.round(performance.now() - t0);
  if (!res.ok) throw new Error(`/healthz failed with HTTP ${res.status}`);
  console.log(`Health endpoint: HTTP ${res.status} (${healthMs} ms)`);

  const ready = await (await fetch(`${TARGET}/readyz`)).json();
  console.log('Readiness:', ready);

  const s = io(TARGET, { transports: ['websocket'], timeout: 10000 });
  await once(s, 'connect');
  const rtts = [];
  for (let i = 0; i < PINGS; i++) {
    const start = performance.now();
    await s.emitWithAck('net:ping', { clientTime: Date.now() });
    rtts.push(performance.now() - start);
    await new Promise((r) => setTimeout(r, 150));
  }
  s.close();

  rtts.sort((a, b) => a - b);
  const avg = rtts.reduce((a, b) => a + b, 0) / rtts.length;
  const p95 = rtts[Math.min(rtts.length - 1, Math.floor(rtts.length * 0.95))];
  console.log(`WebSocket RTT — min: ${rtts[0].toFixed(1)} ms | avg: ${avg.toFixed(1)} ms | p95: ${p95.toFixed(1)} ms | max: ${rtts[rtts.length - 1].toFixed(1)} ms`);
}

main().catch((err) => {
  console.error('Benchmark failed:', err.message);
  process.exit(1);
});
