const ApiError = require('../utils/ApiError');
const { logger } = require('../utils/logger');

// Runs when no route matched.
function notFound(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// One place that turns every error into a clean JSON response.
// Stack traces and internal details are only written to the server log, never sent to the user.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  let status = 500;
  let message = 'Something went wrong on the server.';
  let code = 'INTERNAL_ERROR';
  let details;

  if (err instanceof ApiError) {
    status = err.statusCode;
    message = err.message;
    code = err.code || `HTTP_${status}`;
    details = err.details;
  } else if (err.name === 'ValidationError') {
    status = 400;
    message = Object.values(err.errors).map((e) => e.message).join(' ');
    code = 'VALIDATION_ERROR';
    details = Object.keys(err.errors);
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid value provided.';
    code = 'INVALID_VALUE';
  } else if (err.code === 11000) {
    status = 409;
    message = 'That value is already in use.';
    code = 'DUPLICATE_VALUE';
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError' || err.name === 'NotBeforeError') {
    status = 401;
    message = 'Your session is invalid or has expired. Please log in again.';
    code = 'UNAUTHORIZED';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON.';
    code = 'INVALID_JSON';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body is too large.';
    code = 'BODY_TOO_LARGE';
  } else {
    logger.error({ err, requestId: req.id }, 'Request failed');
  }

  const response = { message, code };
  if (details !== undefined) response.details = details;
  if (process.env.NODE_ENV !== 'production' && status === 500) response.stack = err.stack;
  res.status(status).json(response);
}

module.exports = { notFound, errorHandler };
