export const sendError = (res, status, code, message, details) =>
  res.status(status).json({ error: details ? { code, message, details } : { code, message } });
