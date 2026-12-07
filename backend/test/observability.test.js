// Offline tests of config/observability.js:  npm test   (node --test, no database, no network)
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');

const observability = require('../src/config/observability');

const DSN = 'https://publickey@o0.ingest.example.invalid/1';

// A transport that keeps what would have been sent.
function capture() {
  const sent = [];
  const transport = () => ({
    send: async (envelope) => { sent.push(...envelope[1].map((item) => item[1])); return {}; },
    flush: async () => true,
  });
  return { sent, transport };
}
const events = (sent) => sent.filter((payload) => payload.exception || payload.message);

test('off without a DSN: nothing is built, nothing is started', () => {
  for (const env of [{}, { SENTRY_DSN: '' }, { SENTRY_DSN: '   ' }]) {
    assert.equal(observability.buildOptions(env), null);
    assert.equal(observability.init(env), false);
  }
  assert.equal(observability.isEnabled(), false);
  observability.attachErrorHandler({ use() { throw new Error('must not be called'); } });
});

test('options are privacy first', () => {
  const options = observability.buildOptions({ SENTRY_DSN: DSN, SENTRY_RELEASE: 'abc1234' });
  assert.equal(options.environment, 'production');
  assert.equal(options.release, 'abc1234');
  assert.equal(options.maxBreadcrumbs, 0);
  assert.equal('tracesSampleRate' in options, false);
  const dc = options.dataCollection;
  assert.equal(dc.userInfo, false);
  assert.equal(dc.cookies, false);
  assert.equal(dc.httpHeaders, false);
  assert.deepEqual(dc.httpBodies, []);
  assert.equal(dc.stackFrameVariables, false);
});

test('trace rate is clamped and tolerant', () => {
  const rateOf = (raw) => observability.buildOptions({ SENTRY_DSN: DSN, SENTRY_TRACES_SAMPLE_RATE: raw }).tracesSampleRate;
  assert.equal(rateOf('0.05'), 0.05);
  assert.equal(rateOf('7'), 1);
  for (const raw of ['-1', 'abc', '', '0']) assert.equal(rateOf(raw), undefined, raw);
});

test('scrubEvent keeps only the error, its stack and the URL path', () => {
  const event = {
    request: { url: 'https://x.example/api/logs?lat=1&lng=2', method: 'POST', data: { a: 1 }, cookies: { s: 1 }, headers: { authorization: 'x' }, query_string: 'lat=1' },
    user: { email: 'a@b.co' }, breadcrumbs: [{ message: 'x' }], extra: { y: 1 }, server_name: 'host',
    exception: { values: [{ value: 'no row for a@b.co / 12345678', stacktrace: { frames: [{ vars: { z: 1 } }] } }] },
  };
  const out = observability.scrubEvent(event);
  assert.deepEqual(out.request, { url: 'https://x.example/api/logs', method: 'POST' });
  for (const key of ['user', 'breadcrumbs', 'extra', 'server_name']) assert.equal(key in out, false);
  assert.equal(out.exception.values[0].value, 'no row for [email] / [number]');
  assert.equal('vars' in out.exception.values[0].stacktrace.frames[0], false);
});

test('a bad DSN does not stop the API', () => {
  assert.equal(observability.init({ SENTRY_DSN: 'not a dsn' }), false);
  assert.equal(observability.isEnabled(), false);
});

test('a failing request is reported without its data', async () => {
  const { sent, transport } = capture();
  // built from parts: the SDK attaches source lines around the throw, which must not hold them
  const address = 'reader' + '@example.org';
  const [title, token, cookie, password] = ['poem', 'token', 'cookie', 'hunter2'].map((word) => `${word}-value`);
  assert.equal(observability.init({ SENTRY_DSN: DSN, SENTRY_ENVIRONMENT: 'test', SENTRY_RELEASE: 'abc1234' }, { transport }), true);
  const app = express();
  app.use(express.json());
  app.post('/boom', () => { throw new Error(`failed for ${address}`); });
  observability.attachErrorHandler(app);
  app.use((err, req, res, next) => res.status(500).json({ error: 'x' })); // eslint-disable-line no-unused-vars
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/boom?q=${title}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, cookie: `sid=${cookie}` },
    body: JSON.stringify({ password }),
  });
  assert.equal(response.status, 500);
  await observability.sendTest().then((ids) => assert.ok(ids.message && ids.error));
  server.close();
  const found = events(sent);
  const blob = JSON.stringify(found);
  for (const leaked of [address, title, token, cookie, password]) {
    assert.equal(blob.includes(leaked), false, `leaked ${leaked}`);
  }
  assert.equal(found.length, 3); // the failing request, then the test message and test error
  assert.equal(found[0].environment, 'test');
  assert.equal(found[0].release, 'abc1234');
  assert.equal('user' in found[0], false);
  assert.equal(sent.some((payload) => payload.aggregates), false, 'no release-health session pings');
});
