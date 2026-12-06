// Runs one full generation without the web server and prints progress events.
// Usage: npx tsx --conditions=react-server scripts/smoke-generate.ts "topic"
import { startRun, getRun } from '../lib/server/generation/run';

const requirement = process.argv[2] ?? 'Explain binary search in 5 minutes';
const t0 = Date.now();
const run = startRun({ requirement, agents: { mode: 'auto' }, interactiveMode: process.argv.includes('--interactive') });
const r = getRun(run.id)!;
r.listeners.add((e) => {
  const s = ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
  const brief = JSON.stringify(e).slice(0, 220);
  console.log(`${s}s ${brief}`);
  if (e.type === 'completed' || e.type === 'error') setTimeout(() => process.exit(e.type === 'error' ? 1 : 0), 200);
});
console.log('stage', run.stageId);
