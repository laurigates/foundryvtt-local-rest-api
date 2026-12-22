/**
 * Mirrors console output and uncaught errors to a listener.
 *
 * Wrapping the console makes the browser report this file as the source of
 * every message, whoever logged it. That is why the module captures only
 * where the log buffer is used (see FoundryLocalRestAPI.wantsLogCapture), and
 * why this code has a file of its own: adding it to the browser's ignore list
 * brings the real locations back.
 */

const LEVELS = ['log', 'warn', 'error', 'info'];

/**
 * @param {(level: string, args: unknown[], stack?: string) => void} onEntry
 * @returns {() => void} Stops the capture
 */
export function captureConsole(onEntry) {
  let active = true;
  const wrapped = LEVELS.map((level) => {
    const original = console[level];
    const wrapper = (...args) => {
      original.apply(console, args);
      if (active) onEntry(level, args);
    };
    console[level] = wrapper;
    return { level, original, wrapper };
  });

  const onError = (event) => onEntry('error', [event.message], event.error?.stack);
  const onRejection = (event) =>
    onEntry('error', ['Unhandled Promise Rejection:', event.reason], event.reason?.stack);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  return () => {
    active = false;
    for (const { level, original, wrapper } of wrapped) {
      // Another package may have wrapped the console since; leave its wrapper in place
      if (console[level] === wrapper) console[level] = original;
    }
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
