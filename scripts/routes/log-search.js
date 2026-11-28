/**
 * Log search with a hard time limit (ADR-0007).
 *
 * The caller's regex is matched in a Worker, which is terminated when it
 * runs past SEARCH_TIMEOUT_MS. The pattern guard in ValidationSchemas
 * refuses shapes that are known to backtrack, but it reads only the pattern;
 * how long a match takes also depends on the log text. Only stopping the
 * match bounds that.
 */

/** How long a log search may run before its Worker is terminated. */
const SEARCH_TIMEOUT_MS = 2000;

/** Characters of each log message and stack that a search scans. */
export const SEARCH_SCAN_CHARS = 500;

export class SearchTimeoutError extends Error {
  constructor(timeoutMs) {
    super(
      `pattern took longer than ${timeoutMs} ms to search the log buffer; use a simpler pattern`
    );
    this.name = 'SearchTimeoutError';
  }
}

/**
 * The indices of the fields that match.
 * @param {{source: string, flags: string, fields: Array<[string, string|null]>}} job
 * @returns {number[]}
 */
export function matchIndices(job) {
  const regex = new RegExp(job.source, job.flags);
  const indices = [];
  for (let i = 0; i < job.fields.length; i++) {
    const [message, stack] = job.fields[i];
    if (regex.test(message) || (stack !== null && regex.test(stack))) indices.push(i);
  }
  return indices;
}

/**
 * The Worker's whole program: matchIndices on each message, written out as
 * text. It is not built from `matchIndices.toString()`, because any tool
 * that rewrites the module (coverage counters, a bundler) would rewrite that
 * text too and leave references the Worker cannot resolve. A test runs this
 * source and checks that it agrees with matchIndices.
 */
export const WORKER_SOURCE = `self.onmessage = function (event) {
  try {
    var job = event.data;
    var regex = new RegExp(job.source, job.flags);
    var indices = [];
    for (var i = 0; i < job.fields.length; i++) {
      var message = job.fields[i][0];
      var stack = job.fields[i][1];
      if (regex.test(message) || (stack !== null && regex.test(stack))) indices.push(i);
    }
    self.postMessage({ indices: indices });
  } catch (error) {
    self.postMessage({ error: String((error && error.message) || error) });
  }
};`;

// Made once and kept for the module's lifetime; revoking it after a search
// would break the next one.
let workerUrl = null;
// Set once a Worker failed to start: a page that refused one Blob Worker
// refuses every later one, so later searches skip it.
let workerRefused = false;

/**
 * A Worker running WORKER_SOURCE, or null where the environment cannot make
 * one (Node, jsdom, or a browser that refuses Blob workers).
 * @returns {Worker|null}
 */
export function createSearchWorker() {
  if (
    workerRefused ||
    typeof Worker !== 'function' ||
    typeof Blob !== 'function' ||
    typeof URL?.createObjectURL !== 'function'
  ) {
    return null;
  }
  try {
    workerUrl ??= URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
    return new Worker(workerUrl);
  } catch (error) {
    console.warn('DiagnosticsAPI | Log search runs without a time limit:', error);
    return null;
  }
}

/**
 * Match a search job in a Worker, terminating it after `timeoutMs`.
 *
 * Where no Worker can be made the match runs in the calling thread, without
 * a time limit; in Foundry's browser client a Worker is always available.
 * @returns {Promise<number[]>} the indices of the matching fields
 */
export function runLogSearch(
  job,
  { timeoutMs = SEARCH_TIMEOUT_MS, createWorker = createSearchWorker } = {}
) {
  const worker = createWorker();
  if (!worker) return Promise.resolve(matchIndices(job));

  return new Promise((resolve, reject) => {
    const finish = (settle, value) => {
      clearTimeout(timer);
      worker.terminate();
      settle(value);
    };
    const timer = setTimeout(() => finish(reject, new SearchTimeoutError(timeoutMs)), timeoutMs);
    worker.onmessage = (event) => {
      if (event.data?.error) finish(reject, new Error(event.data.error));
      else finish(resolve, event.data.indices);
    };
    // The Worker program reports its own failures as messages, so `error`
    // means the Worker did not start. A Content-Security-Policy without
    // blob: workers ends up here, not in createSearchWorker: `new Worker`
    // succeeds and the refused script fires `error` later.
    // Keep it that way: an error escaping the program after the match
    // started would rerun a possibly slow match here, with no limit.
    worker.onerror = (event) => {
      workerRefused = true;
      console.warn('DiagnosticsAPI | Log search runs without a time limit:', event?.message);
      try {
        finish(resolve, matchIndices(job));
      } catch (error) {
        finish(reject, error);
      }
    };
    worker.postMessage(job);
  });
}
