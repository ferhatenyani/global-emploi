/**
 * Tiny structured logger. No dependency on a logging framework so this module
 * stays portable; the Next.js app can swap console for its own logger later.
 */
type Level = 'info' | 'warn' | 'error' | 'debug';

function emit(level: Level, scope: string, msg: string, extra?: unknown) {
  const ts = new Date().toISOString();
  const prefix = `[${ts}] ${level.toUpperCase().padEnd(5)} (${scope})`;
  const line = `${prefix} ${msg}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
  if (extra !== undefined) console.log(extra);
}

export function createLogger(scope: string) {
  return {
    info: (msg: string, extra?: unknown) => emit('info', scope, msg, extra),
    warn: (msg: string, extra?: unknown) => emit('warn', scope, msg, extra),
    error: (msg: string, extra?: unknown) => emit('error', scope, msg, extra),
    debug: (msg: string, extra?: unknown) => {
      if (process.env.DEBUG) emit('debug', scope, msg, extra);
    },
  };
}
export type Logger = ReturnType<typeof createLogger>;
