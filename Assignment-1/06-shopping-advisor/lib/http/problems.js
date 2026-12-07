export const sendProblem = (res, status, type, message, issues) =>
  res.status(status).json({ error: { type, message, ...(issues ? { issues } : {}) } });
