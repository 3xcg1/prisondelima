export class AppError extends Error {
  constructor(message, { code = "INTERNAL_ERROR", status = 500, expose = false } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.status = status;
    this.expose = expose;
  }
}

export class ConfigurationError extends AppError {
  constructor(message) {
    super(message, { code: "INVALID_CONFIGURATION", status: 500, expose: true });
  }
}

export class ValidationError extends AppError {
  constructor(message, code = "INVALID_PAYLOAD") {
    super(message, { code, status: 400, expose: true });
  }
}

export function toClientError(error) {
  const appError = error instanceof AppError ? error : null;
  return {
    code: appError?.code || "INTERNAL_ERROR",
    message: appError?.expose ? appError.message : "An unexpected error occurred.",
  };
}

export function createNotFoundHandler() {
  return (request, response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "The requested resource was not found." },
    });
  };
}

export function createHttpErrorHandler(logger) {
  return (error, request, response, next) => {
    if (response.headersSent) {
      return next(error);
    }

    const status = error instanceof AppError ? error.status : 500;
    logger.error("http.request_failed", {
      method: request.method,
      path: request.path,
      status,
      code: error.code || "INTERNAL_ERROR",
      message: error.message,
    });
    return response.status(status).json({ error: toClientError(error) });
  };
}
