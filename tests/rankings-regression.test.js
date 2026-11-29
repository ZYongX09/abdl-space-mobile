import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, Script } from 'node:vm';
import { transform } from 'esbuild';

const source = readFileSync(new URL('../src/pages/Rankings.jsx', import.meta.url), 'utf8');

async function rankingsHarness() {
  const code = source.replace(/^import .*;\n/gm, '').replace('export default function Rankings()', 'function Rankings()');
  const compiled = await transform(code, { loader: 'jsx', jsxFactory: 'h', jsxFragment: 'fragment', format: 'cjs' });
  let cursor = 0, tree = null;
  const state = [], refs = [], effects = [], calls = [], intervals = [];
  const results = [
    { rankings: [{ id: 1, brand: 'Fixture', model: 'First' }], base_scores: { adult: 4.1, baby: 3.2 }, total: 2, hasMore: true },
    { rankings: [{ id: 2, brand: 'Fixture', model: 'Second' }], base_scores: { adult: 4.7, baby: 3.9 }, total: 2, hasMore: false },
  ];
  const h = (type, props, ...children) => ({ type, props: props || {}, children });
  const runtime = {
    h, fragment: Symbol('fragment'), PageLayout: 'PageLayout', LoadingSkeleton: 'LoadingSkeleton', BaseScoreRef: 'BaseScoreRef', Link: 'Link',
    useState(initial) {
      const key = cursor++;
      if (!(key in state)) state[key] = typeof initial === 'function' ? initial() : initial;
      return [state[key], next => { state[key] = typeof next === 'function' ? next(state[key]) : next; }];
    },
    useRef(initial) { const key = cursor++; return refs[key] ||= { current: initial }; },
    useEffect(fn, dependencies) { cursor++; effects.push({ fn, dependencies }); },
    useCallback(fn) { cursor++; return fn; },
    rankingsAPI: { async get(...args) { calls.push(args); return results[calls.length - 1]; } },
    useToast: () => ({ error: assert.fail }), useAuth: () => ({ user: null }), useNavigate: () => () => {},
  };
  const sandbox = createContext({ ...runtime, module: { exports: {} }, exports: {}, require: () => { throw new Error('Rankings sandbox does not resolve imports'); } });
  for (const name of ['document', 'setInterval', 'clearInterval']) Object.defineProperty(sandbox, name, {
    configurable: true,
    get: () => name === 'setInterval' ? ((fn, delay) => { intervals.push({ fn, delay }); return intervals.length; })
      : name === 'clearInterval' ? (id => { intervals.splice(id - 1, 1); })
        : ({ hidden: false, addEventListener() {}, removeEventListener() {} }),
  });
  const Component = new Script(`${compiled.code};Rankings`, { filename: 'Rankings.jsx' }).runInContext(sandbox);
  const render = () => { cursor = 0; effects.length = 0; tree = Component(); return tree; };
  const flush = async () => { for (let index = 0; index < 20; index++) await Promise.resolve(); };
  return { state, calls, intervals, render, flush, tree: () => tree, effects };
}

function findNode(node, predicate) {
  if (Array.isArray(node)) {
    for (const child of node) { const found = findNode(child, predicate); if (found) return found; }
    return null;
  }
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  return findNode(node.children || [], predicate);
}

function textContent(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textContent).join('');
  return node && typeof node === 'object' ? textContent(node.children || []) : '';
}

test('排行榜不再轮询limit=1；用户加载更多时同一列表响应更新基准分', async () => {
  const harness = await rankingsHarness();
  harness.render();
  for (const effect of harness.effects) effect.fn();
  await harness.flush();

  assert.equal(harness.calls.length, 1, 'mount performs only the normal list request');
  assert.deepEqual(harness.calls[0], ['hot', undefined, 10, 0, 20]);
  assert.equal(harness.calls.some(([, , limit]) => limit === 1), false);
  assert.equal(harness.intervals.length, 0, 'mount creates no self-running baseline timer');

  harness.render();
  const loadMore = findNode(harness.tree(), node => node.type === 'button'
    && textContent(node).includes('加载更多'));
  assert.ok(loadMore, 'interactive load-more button is rendered');
  await loadMore.props.onClick();
  await harness.flush();

  assert.equal(harness.calls.length, 2);
  assert.deepEqual(harness.calls[1], ['hot', undefined, 10, 1, 20]);
  assert.equal(harness.calls.some(([, , limit]) => limit === 1), false);
  harness.render();
  const baseline = findNode(harness.tree(), node => node.type === 'BaseScoreRef');
  assert.deepEqual({ adult: baseline.props.adultScore, baby: baseline.props.babyScore }, { adult: 4.7, baby: 3.9 });
  assert.equal(harness.state[1].length, 2, 'existing pagination appends the requested list page');
  assert.equal(harness.intervals.length, 0);
});
