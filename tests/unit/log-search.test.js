/**
 * Log search in a terminable Worker (#53, ADR-0007).
 *
 * The regex guard in ValidationSchemas is a heuristic over the pattern's
 * source; it cannot see the log text, so an accepted pattern can still be
 * slow. runLogSearch runs the match in a Worker and terminates it after a
 * time limit, so no pattern can hold the GM's browser tab longer than that.
 */

import {
  SearchTimeoutError,
  WORKER_SOURCE,
  createSearchWorker,
  matchIndices,
  runLogSearch
} from '../../scripts/routes/log-search.js';

const job = {
  source: 'boom',
  flags: 'i',
  fields: [
    ['all fine', null],
    ['BOOM here', null],
    ['quiet', 'Error: boom\n at x'],
    ['quiet', 'Error: other']
  ]
};

/** A Worker double: posts back what `respond` returns, or nothing. */
function fakeWorker(respond) {
  const worker = {
    terminate: jest.fn(),
    postMessage: jest.fn((data) => {
      const reply = respond?.(data);
      if (reply !== undefined) setTimeout(() => worker.onmessage({ data: reply }), 0);
    })
  };
  return worker;
}

describe('matchIndices', () => {
  test('answers the indices whose message or stack matches', () => {
    expect(matchIndices(job)).toEqual([1, 2]);
  });
});

describe('WORKER_SOURCE', () => {
  function runSource(data) {
    const self = { postMessage: jest.fn() };
    new Function('self', WORKER_SOURCE)(self);
    self.onmessage({ data });
    return self.postMessage.mock.calls[0][0];
  }

  test.each([
    ['the sample job', job],
    ['case-sensitive', { ...job, flags: '' }],
    ['no fields', { ...job, fields: [] }],
    [
      'a stack-only match',
      {
        source: 'at x',
        flags: '',
        fields: [
          ['m', 'Error\n at x'],
          ['n', null]
        ]
      }
    ]
  ])('agrees with matchIndices: %s', (_name, data) => {
    expect(runSource(data)).toEqual({ indices: matchIndices(data) });
  });

  test('reports a failure as a message instead of throwing', () => {
    expect(runSource({ ...job, source: '(' })).toEqual({ error: expect.any(String) });
  });
});

describe('runLogSearch', () => {
  test('answers the worker result and terminates the worker', async () => {
    const worker = fakeWorker((data) => ({ indices: matchIndices(data) }));

    await expect(runLogSearch(job, { createWorker: () => worker })).resolves.toEqual([1, 2]);
    expect(worker.terminate).toHaveBeenCalled();
  });

  test('terminates a worker that does not answer in time', async () => {
    const worker = fakeWorker(() => undefined);

    const search = runLogSearch(job, { createWorker: () => worker, timeoutMs: 20 });

    await expect(search).rejects.toBeInstanceOf(SearchTimeoutError);
    await expect(search).rejects.toThrow('20 ms');
    expect(worker.terminate).toHaveBeenCalled();
  });

  test('rejects with the error the worker reports', async () => {
    const worker = fakeWorker(() => ({ error: 'Invalid regular expression' }));

    await expect(runLogSearch(job, { createWorker: () => worker })).rejects.toThrow(
      'Invalid regular expression'
    );
    expect(worker.terminate).toHaveBeenCalled();
  });

  test('falls back to the calling thread when the Worker fails to load (CSP)', async () => {
    // A Content-Security-Policy without blob: workers does not make
    // `new Worker` throw: the Worker fires `error` once its script is refused
    // (checked in Chromium through Playwright).
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const worker = {
      terminate: jest.fn(),
      postMessage: jest.fn(() => setTimeout(() => worker.onerror({ message: undefined }), 0))
    };

    await expect(runLogSearch(job, { createWorker: () => worker })).resolves.toEqual([1, 2]);
    expect(worker.terminate).toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();

    // Later searches skip the refused Worker even where Worker exists
    global.Worker = jest.fn();
    try {
      expect(createSearchWorker()).toBeNull();
      expect(global.Worker).not.toHaveBeenCalled();
    } finally {
      delete global.Worker;
    }
  });

  test('searches in the calling thread where no Worker can be made', async () => {
    await expect(runLogSearch(job, { createWorker: () => null })).resolves.toEqual([1, 2]);
  });
});

describe('createSearchWorker', () => {
  test('answers null where the environment has no Worker (Node, jsdom)', () => {
    expect(typeof Worker).toBe('undefined');
    expect(createSearchWorker()).toBeNull();
  });

  test('builds a Worker from a Blob URL where the browser has one', () => {
    // A fresh module copy: an earlier test left this one marked as refused
    let createSearchWorker;
    jest.isolateModules(() => {
      ({ createSearchWorker } = require('../../scripts/routes/log-search.js'));
    });
    const made = [];
    global.Worker = jest.fn(function (url) {
      made.push(url);
    });
    const createObjectURL = jest.fn(() => 'blob:search');
    const realURL = global.URL;
    global.URL = { createObjectURL };
    try {
      expect(createSearchWorker()).toBeInstanceOf(global.Worker);
      expect(made).toEqual(['blob:search']);
    } finally {
      delete global.Worker;
      global.URL = realURL;
    }
  });
});
