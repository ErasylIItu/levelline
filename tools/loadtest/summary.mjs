// Short summary of one load-test run + the server monitor for the same minutes:
//   node tools/loadtest/summary.mjs loadtest-report-kz-s100.json monitor.csv 17:05 17:15
import { readFileSync } from 'node:fs';
const [file, csv, from, to] = process.argv.slice(2);
const r = JSON.parse(readFileSync(file, 'utf8'));
const FILES = new Set(['picture', 'video', 'voice_upload']), SIGN = new Set(['sign_in', 'sign_in_try']);
const sum = (rows, f) => rows.reduce((a, x) => a + f(x), 0);
const api = r.rows.filter(x => !FILES.has(x.op) && !SIGN.has(x.op) && x.op !== 'setup_plan');
const files = r.rows.filter(x => FILES.has(x.op));
const n = sum(r.rows, x => x.count), bad = sum(r.rows, x => x.bad);
const worst = [...api].sort((a, b) => b.p95 - a.p95).slice(0, 4).map(x => `${x.op} ${x.p95}`).join(', ');
console.log(`students ${r.students} (came in ${r.cameIn}), ${r.minutes} min, stopped: ${r.stopped || 'no'}`);
console.log(`requests ${n}, errors ${bad} (${(100 * bad / Math.max(1, n)).toFixed(2)}%), peak ${r.peakRps}/s, exercises ${r.exercisesDone}`);
console.log(`database answers: p95 worst ${worst} ms; share of answers over 1 s: ` + (() => { let over = 0, all = 0; for (const x of api) { all += x.count; if (x.p95 > 1000) over += x.count * 0.05; if (x.p50 > 1000) over += x.count * 0.45; } return `<= ${(100 * over / Math.max(1, all)).toFixed(1)}%`; })());
for (const x of files) console.log(`${x.op}: ${x.count}, ${x.mb} MB, p50 ${x.p50} p95 ${x.p95} max ${x.max} ms, errors ${x.bad}`);
const errs = r.rows.filter(x => x.bad).map(x => `${x.op}: ${JSON.stringify(x.errors)}`); if (errs.length) console.log('errors by kind:', errs.join(' | '));
if (Object.keys(r.errorSamples || {}).length) console.log('error samples:', JSON.stringify(r.errorSamples).slice(0, 400));
if (csv) {
  const lines = readFileSync(csv, 'utf8').trim().split('\n'), head = lines[0].split(',');
  const rows = lines.slice(1).map(l => Object.fromEntries(l.split(',').map((v, i) => [head[i], v]))).filter(x => (!from || x.time >= from) && (!to || x.time <= to));
  const col = k => rows.map(x => parseFloat(x[k])).filter(Number.isFinite);
  const max = k => Math.max(...col(k)), min = k => Math.min(...col(k)), avg = k => (col(k).reduce((a, b) => a + b, 0) / Math.max(1, col(k).length)).toFixed(1);
  console.log(`server (${rows.length} points): CPU avg ${avg('cpu_busy_pct')}% max ${max('cpu_busy_pct')}%, load max ${max('load1')}, free memory min ${min('mem_avail_mb')} MB, swap max ${max('swap_used_mb')} MB`);
  console.log(`server channel out: avg ${avg('tx_mbit')} max ${max('tx_mbit')} Mbit/s (limit 100); db connections max ${max('db_conns')}, active max ${max('db_active')}; CPU max db ${max('db_cpu')}% rest ${max('rest_cpu')}% auth ${max('auth_cpu')}% storage ${max('storage_cpu')}% gateway ${max('gw_cpu')}%; disk ${max('disk_pct')}%`);
}
