/**
 * Errors the API answers with on purpose. Throw these from use cases; the error
 * middleware turns them into `{ error }` JSON with the right status, which is the
 * shape the web app's ApiError expects. Anything else becomes a 500.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** extra fields merged into the JSON body next to `error` */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) { super(400, message, details); }
}
export class UnauthorizedError extends AppError {
  constructor(message: string) { super(401, message); }
}
export class ForbiddenError extends AppError {
  constructor(message: string) { super(403, message); }
}
export class NotFoundError extends AppError {
  constructor(message: string) { super(404, message); }
}
export class TooManyRequestsError extends AppError {
  constructor(message: string) { super(429, message); }
}
