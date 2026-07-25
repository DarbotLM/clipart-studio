/* Offline image-tagging benchmark for the local SVG corpus.
 * Usage: node eval-pipeline.js [sampleCount]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = __dirname;
const STATE_DIR = path.join(ROOT, 'eval-state');
const OUT_DIR = path.join(ROOT, 'eval-out');
const SAMPLE_SIZE = Math.max(15, Number(process.argv[2] || 120));
const AGENTS = ['filename-agent', 'taxonomy-agent', 'svg-structure-agent'];

fs.mkdirSync(STATE_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

function readCorpus() {
  const source = fs.readFileSync(path.join(ROOT, 'clipart-data.js'), 'utf8');
  return [...source.matchAll(/"(svgs\/[^"]+\.svg)"/g)].map(match => {
    const svgPath = match[1];
    const filename = path.basename(svgPath, '.svg');
    const parts = filename.split(',');
    const legacyId = /^MC\d+$/i.test(parts.at(-1)) ? parts.pop() : '';
    return {
      assetId: legacyId || crypto.createHash('sha1').update(svgPath).digest('hex').slice(0, 12),
      path: svgPath,
      filenameTags: parts.filter(Boolean).map(tag => tag.toLowerCase().replace(/_/g, ' '))
    };
  });
}

function readIndex() {
  const source = fs.readFileSync(path.join(ROOT, 'clipart-index.js'), 'utf8');
  const window = {};
  vm.runInNewContext(source, { window });
  return window;
}

function hash32(value) {
  let hash = 2166136261;
  for (const char of value) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededOrder(items) {
  return items
    .map((item, index) => ({ item, index, score: hash32(`20260725:${item.assetId}`) }))
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .map(entry => entry.item);
}

function normalizeTag(tag) {
  return tag.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function readSvg(asset) {
  return fs.readFileSync(path.join(ROOT, asset.path.replace(/\//g, path.sep)), 'utf8');
}

function renderProbe(svg) {
  const xmlOk = /^<\?xml|^<!DOCTYPE|^<svg|^\s*<svg/i.test(svg);
  const svgRootOk = /<svg\b/i.test(svg);
  const viewBoxOk = /\bviewBox\s*=/i.test(svg);
  const externalRefCount = (svg.match(/(?:href|url)\s*=\s*["']?(?!#)[^"'\s)]+/gi) || []).length;
  const textNodeCount = (svg.match(/<text\b/gi) || []).length;
  const renderOk = xmlOk && svgRootOk && viewBoxOk;
  const blankRender = !/<(?:path|rect|circle|ellipse|polygon|polyline|line|g)\b/i.test(svg);
  let renderStatus = 'ok';
  const renderIssues = [];
  if (!renderOk) {
    renderStatus = 'broken';
    renderIssues.push('parse_or_svg_root');
  } else if (blankRender) {
    renderStatus = 'broken';
    renderIssues.push('blank_render');
  } else {
    if (externalRefCount > 0) renderIssues.push('external_ref');
    if (textNodeCount > 4) renderIssues.push('text_heavy');
    if (renderIssues.length) renderStatus = 'questionable';
  }
  return { xmlOk, svgRootOk, viewBoxOk, renderOk, externalRefCount, textNodeCount, renderStatus, renderIssues };
}

function iconGrade(asset, probe, index) {
  const score = Number(index.ICON[asset.index] || 0);
  if (probe.renderStatus === 'broken') return 1;
  if (score >= 65) return 5;
  if (score >= 50) return 4;
  if (score >= 35) return 3;
  if (score >= 20) return 2;
  return 1;
}

function goldFor(asset, index, probe) {
  const categoryIndex = Number(index.CAT[asset.index]);
  const category = categoryIndex >= 0 && index.CATS[categoryIndex] ? index.CATS[categoryIndex].k : 'uncategorized';
  const tags = [...new Set(asset.filenameTags.map(normalizeTag).filter(Boolean))].slice(0, 5);
  return {
    primaryCategory: category,
    canonicalTags: tags.length ? tags : ['untagged'],
    iconGrade: iconGrade(asset, probe, index),
    renderStatus: probe.renderStatus,
    renderIssues: probe.renderIssues,
    source: 'silver-labels:filename-and-deterministic-probes'
  };
}

function agentTurn(agentId, asset, context) {
  if (agentId === 'filename-agent') {
    return {
      proposedTags: asset.filenameTags.slice(0, 5).map(normalizeTag),
      category: context.heuristicCategory,
      iconGrade: context.heuristicIconGrade,
      renderStatus: context.probe.renderStatus,
      confidence: 0.82,
      evidence: ['filename tag payload', 'generated index category']
    };
  }
  if (agentId === 'taxonomy-agent') {
    const tags = asset.filenameTags.map(normalizeTag).filter(Boolean);
    return {
      proposedTags: [...new Set(tags)].slice(0, 5),
      category: context.heuristicCategory,
      iconGrade: context.heuristicIconGrade,
      renderStatus: context.probe.renderStatus,
      confidence: context.heuristicCategory === 'uncategorized' ? 0.42 : 0.76,
      evidence: ['existing category keyword taxonomy', `round-robin prior turns: ${context.priorTurns}`]
    };
  }
  return {
    proposedTags: context.probe.textNodeCount > 4 ? ['text-heavy'] : ['vector-art'],
    category: context.heuristicCategory,
    iconGrade: context.heuristicIconGrade,
    renderStatus: context.probe.renderStatus,
    confidence: context.probe.renderStatus === 'ok' ? 0.74 : 0.91,
    evidence: ['SVG root probe', 'viewBox probe', `text nodes: ${context.probe.textNodeCount}`]
  };
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function scoreRun(assets, predictions) {
  let categoryCorrect = 0;
  let renderCorrect = 0;
  let tagPrecision = [];
  let tagRecall = [];
  let iconErrors = [];
  for (const asset of assets) {
    const result = predictions[asset.assetId];
    const gold = asset.gold;
    const final = result.consensus;
    if (final.category === gold.primaryCategory) categoryCorrect++;
    if (final.renderStatus === gold.renderStatus) renderCorrect++;
    const predicted = new Set(final.proposedTags);
    const expected = new Set(gold.canonicalTags);
    const overlap = [...predicted].filter(tag => expected.has(tag)).length;
    tagPrecision.push(predicted.size ? overlap / predicted.size : 0);
    tagRecall.push(expected.size ? overlap / expected.size : 0);
    iconErrors.push(Math.abs(Number(final.iconGrade) - gold.iconGrade));
  }
  const precision = average(tagPrecision);
  const recall = average(tagRecall);
  return {
    assetCount: assets.length,
    categoryAccuracy: categoryCorrect / assets.length,
    renderAccuracy: renderCorrect / assets.length,
    tagPrecision: precision,
    tagRecall: recall,
    tagF1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
    iconMeanAbsoluteError: average(iconErrors),
    averageConfidence: average(assets.map(asset => predictions[asset.assetId].consensus.confidence))
  };
}

function writeReport(report) {
  const json = JSON.stringify(report, null, 2);
  fs.writeFileSync(path.join(OUT_DIR, 'run-report.json'), `${json}\n`);
  const safe = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const metricRows = Object.entries(report.metrics).map(([key, value]) =>
    `<tr><th>${safe(key)}</th><td>${typeof value === 'number' ? value.toFixed(4) : safe(value)}</td></tr>`).join('');
  const errors = report.assets.filter(asset => asset.consensus.category !== asset.gold.primaryCategory ||
    asset.consensus.renderStatus !== asset.gold.renderStatus).slice(0, 30);
  const errorRows = errors.map(asset =>
    `<tr><td>${safe(asset.assetId)}</td><td>${safe(asset.gold.primaryCategory)}</td><td>${safe(asset.consensus.category)}</td><td>${safe(asset.gold.renderStatus)}</td><td>${safe(asset.consensus.renderStatus)}</td></tr>`).join('');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Clipart Studio Agent Evaluation</title>
<style>body{font:15px system-ui;margin:0;background:#172d26;color:#f3efe0}main{max-width:1100px;margin:auto;padding:28px}section{background:#24463a;border:1px solid #6cc04a;border-radius:12px;padding:18px;margin:16px 0}h1{color:#a9e08c}h2{color:#7fd0ec}table{border-collapse:collapse;width:100%}th,td{padding:8px;border-bottom:1px solid #507568;text-align:left}th{color:#ffb066}.muted{color:#cfd8cf}.badge{display:inline-block;padding:5px 10px;border-radius:14px;background:#2f9fd0;color:#04263a;margin-right:8px}</style></head>
<body><main><h1>Clipart Studio Agent Evaluation</h1><p class="muted">Offline round-robin benchmark. Labels are silver labels derived from the local filename taxonomy and deterministic SVG probes.</p>
<section><h2>Run</h2><span class="badge">${safe(report.runId)}</span><span class="badge">${report.assets.length} assets</span><span class="badge">${AGENTS.length} agents</span><p>Seed: ${safe(report.seed)}. Agent order: ${safe(AGENTS.join(' -> '))}.</p></section>
<section><h2>Metrics</h2><table>${metricRows}</table></section>
<section><h2>Review queue</h2><p>${errors.length} sampled disagreements shown below.</p><table><tr><th>Asset</th><th>Gold category</th><th>Consensus category</th><th>Gold render</th><th>Consensus render</th></tr>${errorRows || '<tr><td colspan="5">No disagreements in sample.</td></tr>'}</table></section>
<section><h2>Method</h2><p>Each asset receives one turn from each local adapter. Every turn is appended to <code>eval-state/turn-log.jsonl</code>; mutable progress is stored in <code>eval-state/run-manifest.json</code>. Remote providers are intentionally not used.</p></section>
</main></body></html>`;
  fs.writeFileSync(path.join(OUT_DIR, 'run-report.html'), html);
}

const corpus = readCorpus();
const index = readIndex();
const byPath = new Map((index.CLIPART || []).map((item, indexValue) => [item, indexValue]));
const candidates = seededOrder(corpus)
  .filter(asset => byPath.has(asset.path))
  .map(asset => ({ ...asset, index: byPath.get(asset.path) }))
  .slice(0, SAMPLE_SIZE);
const runId = `offline-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const manifestPath = path.join(STATE_DIR, 'run-manifest.json');
const turnsPath = path.join(STATE_DIR, 'turn-log.jsonl');
const manifest = {
  runId,
  seed: '20260725',
  status: 'running',
  sampleSize: candidates.length,
  currentAssetIndex: 0,
  currentRound: 1,
  maxRounds: 1,
  agentOrder: AGENTS,
  benchmark: 'silver-v1'
};
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
fs.writeFileSync(turnsPath, '');

const results = {};
for (let position = 0; position < candidates.length; position++) {
  const asset = candidates[position];
  const svg = readSvg(asset);
  const probe = renderProbe(svg);
  const categoryIndex = Number(index.CAT[asset.index]);
  const heuristicCategory = categoryIndex >= 0 && index.CATS[categoryIndex] ? index.CATS[categoryIndex].k : 'uncategorized';
  const context = {
    heuristicCategory,
    heuristicIconGrade: iconGrade(asset, probe, index),
    probe,
    priorTurns: 0
  };
  asset.gold = goldFor(asset, index, probe);
  const turns = [];
  for (let turn = 0; turn < AGENTS.length; turn++) {
    context.priorTurns = turns.length;
    const output = agentTurn(AGENTS[turn], asset, context);
    const event = {
      runId, assetId: asset.assetId, round: 1, turn: turn + 1,
      agent: AGENTS[turn], action: 'propose-and-review', output,
      timestamp: new Date().toISOString()
    };
    turns.push(event);
    fs.appendFileSync(turnsPath, `${JSON.stringify(event)}\n`);
  }
  const consensus = {
    proposedTags: [...new Set(turns.flatMap(turn => turn.output.proposedTags))].slice(0, 5),
    category: turns.at(-1).output.category,
    iconGrade: turns.at(-1).output.iconGrade,
    renderStatus: turns.at(-1).output.renderStatus,
    confidence: average(turns.map(turn => turn.output.confidence))
  };
  results[asset.assetId] = { turns, consensus };
  manifest.currentAssetIndex = position + 1;
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

manifest.status = 'complete';
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
const report = {
  runId,
  seed: manifest.seed,
  benchmark: manifest.benchmark,
  agents: AGENTS,
  metrics: scoreRun(candidates, results),
  assets: candidates.map(asset => ({ ...asset, ...results[asset.assetId] }))
};
writeReport(report);
fs.writeFileSync(path.join(OUT_DIR, 'benchmark.json'), `${JSON.stringify(candidates, null, 2)}\n`);
console.log(JSON.stringify({
  runId,
  assets: candidates.length,
  agents: AGENTS.length,
  metrics: report.metrics,
  report: path.relative(ROOT, path.join(OUT_DIR, 'run-report.html'))
}, null, 2));
