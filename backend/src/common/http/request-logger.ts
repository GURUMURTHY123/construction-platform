import type { RequestHandler } from 'express';

/**
 * Prints one line per API call when the response is finished, for example:
 *   2026-12-06T10:15:02.120Z GET /api/v1/tasks?projectId=… 200 12.4ms user=64f… id=3b2…
 * Only the method, path, status, time, caller and request id are logged: never bodies (passwords) or
 * headers (tokens). The request id is also returned to the client, so a report can be matched to the line.
 */
export function requestLogger({ enabled }: { enabled: boolean }): RequestHandler {
  return (req, res, next) => {
    // The health check runs every few seconds in Docker; logging it would bury the real calls.
    if (!enabled || req.path === '/api/v1/health') return next();
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1_000_000;
      const user = req.user ? ` user=${req.user.id}` : '';
      console.log(
        `${new Date().toISOString()} ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms${user} id=${req.requestId}`,
      );
    });
    next();
  };
}
