'use strict';
// Base MongoDB temporaire uniquement. Ne lit jamais MONGO_URI.
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const levels = { pilote: 10, regional: 100, etendu: 1000, national: 10000 };
const scale = process.argv[2] ?? 'pilote';
const schools = levels[scale];
assert(Number.isInteger(schools), 'Choisir pilote, regional, etendu ou national');
const count = schools * 500;
const id = n => n.toString(16).padStart(24, '0');
function row(i) {
  return {
    _id: id(i + 1), ecoleId: id(1 + Math.floor(i / 500)),
    sectionId: id(1 + Math.floor(i / 25)), actif: true,
    parentIds: [id(1 + Math.floor(i / 2))], parentIdsRevoques: [],
  };
}
async function measure(n, concurrency, read) {
  const values = [];
  let next = 0;
  const start = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < n) {
      const i = next++;
      const begin = performance.now();
      await read(i);
      values.push(performance.now() - begin);
    }
  }));
  values.sort((a,b) => a - b);
  const pct = p => Number(values[Math.ceil(n * p) - 1].toFixed(2));
  return { requests: values.length, concurrency, p50ms: pct(.5), p95ms: pct(.95),
    p99ms: pct(.99), requestsPerSecond: Math.round(n * 1000 / (performance.now() - start)) };
}
async function main() {
  if (process.argv.includes('--check')) {
    for (let school = 0; school < schools; school++) {
      const a = row(500 * school);
      const b = row(500 * school + 499);
      assert.equal(a.ecoleId, b.ecoleId);
      assert.notEqual(a.ecoleId, row(500 * school + 500).ecoleId);
      assert.equal(a.parentIds[0], row(500 * school + 1).parentIds[0]);
    }
    const seen = new Set();
    const res = await measure(200, 8, i => seen.add(i));
    assert.equal(res.requests, 200);
    assert.equal(seen.size, 200);
    console.log('Générateur et chronométrage validés sans base :', scale);
    return;
  }
  require('reflect-metadata');
  const mongoose = require('mongoose');
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const { EleveSchema } = require('../dist/eleves/eleve.schema');
  const { parentLinkFilter } = require('../dist/eleves/student-scope');
  const oid = s => new mongoose.Types.ObjectId(s);
  function document(i) {
    const v = row(i);
    return { ...v, _id: oid(v._id), ecoleId: oid(v.ecoleId),
      sectionId: oid(v.sectionId), parentIds: v.parentIds.map(oid) };
  }
  const server = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
  const db = mongoose.createConnection();
  try {
    await db.openUri(server.getUri('doniso_bench'), { autoIndex: false });
    const pupils = db.model('Eleve', EleveSchema);
    await pupils.createIndexes();
    for (let base = 0; base < count; base += 2000) {
      const batch = Array.from({ length: Math.min(2000, count - base) }, (_, j) => document(base + j));
      await pupils.collection.insertMany(batch);
    }
    for (const family of [true, false]) {
      const filter = r => ({ ecoleId: r.ecoleId, actif: true,
        ...(family ? parentLinkFilter(r.parentIds[0]) : { sectionId: r.sectionId }) });
      const query = r => pupils.find(filter(r)).select('_id ecoleId').lean();
      const plan = await query(document(0)).explain('executionStats');
      const stats = plan.executionStats;
      assert.equal(stats.nReturned, family ? 2 : 25);
      assert.ok(stats.totalDocsExamined <= 2 * stats.nReturned, 'Trop de dossiers inspectés');
      const read = async i => {
        const sample = document((i * 7919) % count);
        const result = await query(sample);
        assert.equal(result.length, family ? 2 : 25);
        assert.ok(result.every(v => String(v.ecoleId) === String(sample.ecoleId)));
      };
      for (let i = 0; i < 10; i++) await read(i);
      const timings = await measure(500, 10, read);
      console.log(JSON.stringify({ scale, schools, count, query: family ? 'famille' : 'classe',
        docsExamined: stats.totalDocsExamined, keysExamined: stats.totalKeysExamined, ...timings }));
    }
  } finally {
    try { await db.close(); } finally { await server.stop(); }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
