const LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40, fatal: 50 });

function normaliseContext(context) {
  return Object.fromEntries(
    Object.entries(context).filter(([, value]) => value !== undefined),
  );
}

/** Emit one JSON record per operational event for machine-readable logs. */
export function createLogger({ write = console.log, now = () => new Date().toISOString() } = {}) {
  function log(level, event, context = {}) {
    const record = {
      timestamp: now(),
      level,
      event,
      ...normaliseContext(context),
    };
    write(JSON.stringify(record));
  }

  return Object.freeze({
    levels: LEVELS,
    debug: (event, context) => log("debug", event, context),
    info: (event, context) => log("info", event, context),
    warn: (event, context) => log("warn", event, context),
    error: (event, context) => log("error", event, context),
    fatal: (event, context) => log("fatal", event, context),
  });
}
