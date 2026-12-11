// An error that carries an HTTP status code, so controllers can simply `throw new ApiError(404, '...')`.
class ApiError extends Error {
  constructor(statusCode, message, code, details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

module.exports = ApiError;
