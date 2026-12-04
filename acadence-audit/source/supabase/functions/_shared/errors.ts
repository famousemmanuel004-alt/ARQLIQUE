export class ApiError extends Error {
  status: number;
  code: string;

  constructor(
    message: string,
    status = 500,
    code = "INTERNAL_ERROR",
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function unauthorized(
  message = "Authentication required",
): ApiError {
  return new ApiError(
    message,
    401,
    "UNAUTHORIZED",
  );
}

export function forbidden(
  message = "Insufficient permissions",
): ApiError {
  return new ApiError(
    message,
    403,
    "FORBIDDEN",
  );
}

export function badRequest(
  message = "Invalid request",
): ApiError {
  return new ApiError(
    message,
    400,
    "BAD_REQUEST",
  );
}

export function notFound(
  message = "Resource not found",
): ApiError {
  return new ApiError(
    message,
    404,
    "NOT_FOUND",
  );
}