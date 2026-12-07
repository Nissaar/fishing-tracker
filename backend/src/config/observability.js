// Optional error reporting to Sentry (Sentry cloud, free Developer plan).
//
// SENTRY_DSN unset or empty means OFF: @sentry/node is not even loaded and
// nothing leaves the container. Turn it on by setting SENTRY_DSN in
// backend/.env and recreating the backend; turn it off by unsetting it.
//
// Built for a small free quota and for private data (accounts, catch logs,
// positions, e-mail addresses):
//  - the SDK is told to collect nothing on its own except the error and its
//    stack (dataCollection: no user, cookies, headers, bodies, query string,
//    database or queue data, local variables), and beforeSend removes the same
//    again in case a future SDK default changes;
//  - no tracing (SENTRY_TRACES_SAMPLE_RATE is read but defaults to 0 = off),
//    no release-health sessions, no breadcrumbs;
//  - a bad DSN is logged and ignored: it must never stop the API.
'use strict';

// sentry-sdk for Node 11.x has no `sendDefaultPii`; `dataCollection` replaced it
// and its defaults collect much more, so everything is switched off here.
const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const LONG_NUMBER = /\d{6,}/g;
const redact = (text) => text.replace(EMAIL, '[email]').replace(LONG_NUMBER, '[number]').slice(0, 500);

// Removes everything but the error, its stack and the URL path.
function scrubEvent(event) {
  if (event.request) {
    for (const key of ['data', 'cookies', 'headers', 'query_string', 'env']) delete event.request[key];
    if (typeof event.request.url === 'string') event.request.url = event.request.url.split('?')[0].split('#')[0];
  }
  for (const key of ['user', 'breadcrumbs', 'extra', 'server_name']) delete event[key];
  for (const exc of (event.exception && event.exception.values) || []) {
    if (typeof exc.value === 'string') exc.value = redact(exc.value);
    for (const frame of (exc.stacktrace && exc.stacktrace.frames) || []) delete frame.vars;
  }
  if (typeof event.message === 'string') event.message = redact(event.message);
  return event;
}

function rate(raw) {
  const n = parseFloat(String(raw || '').trim());
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0;
}

// The init options from the environment, or null when SENTRY_DSN is not set.
function buildOptions(env) {
  const dsn = String(env.SENTRY_DSN || '').trim();
  if (!dsn) return null;
  const tracesSampleRate = rate(env.SENTRY_TRACES_SAMPLE_RATE);
  const options = {
    dsn,
    environment: String(env.SENTRY_ENVIRONMENT || 'production').trim(),
    dataCollection: DATA_COLLECTION,
    maxBreadcrumbs: 0,
    beforeSend: scrubEvent,
  };
  const release = String(env.SENTRY_RELEASE || '').trim();
  if (release) options.release = release;
  // Left out entirely when 0: a rate of 0 would still create spans.
  if (tracesSampleRate > 0) options.tracesSampleRate = tracesSampleRate;
  return options;
}

let Sentry = null;

// Starts Sentry if SENTRY_DSN is set. Returns true when it is on.
function init(env = process.env, extra = {}) {
  const options = buildOptions(env);
  if (!options) return false;
  try {
    Sentry = require('@sentry/node');
    Sentry.init({
      ...options,
      // no performance instrumentation, no release-health session pings (the default
      // Http integration, set to sessions off), no module list
      defaultIntegrations: Sentry.getDefaultIntegrationsWithoutPerformance()
        .filter((integration) => !['ProcessSession', 'Modules', 'Http'].includes(integration.name))
        .concat(Sentry.httpIntegration({ sessions: false, breadcrumbs: false, maxRequestBodySize: 'none' })),
      ...extra,
    });
    // An unparsable DSN does not throw: the SDK logs it and stays disabled.
    const client = Sentry.getClient();
    if (!client || !client.getDsn()) {
      Sentry = null;
      console.warn('Sentry not started: SENTRY_DSN was rejected');
      return false;
    }
    return true;
  } catch (err) {
    Sentry = null;
    console.warn(`Sentry not started: ${err && err.name}`);
    return false;
  }
}

const isEnabled = () => Sentry !== null;

// Express: call after the routes and BEFORE the app's own error handler.
function attachErrorHandler(app) {
  if (Sentry) Sentry.setupExpressErrorHandler(app);
}

// For handlers that exit the process right after: report, wait up to 2 s, then resolve.
async function reportFatal(err) {
  if (!Sentry) return;
  try {
    Sentry.captureException(err);
    await Sentry.flush(2000);
  } catch (_) { /* reporting must not hide the real failure */ }
}

// One test message and one test error, for `npm run sentry-test`.
async function sendTest() {
  if (!Sentry) throw new Error('Sentry is off: SENTRY_DSN is not set (or was rejected).');
  const message = Sentry.captureMessage('Fishing tracker Sentry test (message)', 'info');
  const error = Sentry.captureException(new Error('Fishing tracker Sentry test (error)'));
  await Sentry.flush(10000);
  return { message, error };
}

module.exports = { DATA_COLLECTION, scrubEvent, buildOptions, init, isEnabled, attachErrorHandler, reportFatal, sendTest };
