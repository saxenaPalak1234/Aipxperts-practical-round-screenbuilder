/**
 * The complete, fixed set of error codes from the API contract.
 * Every error response is `{ error: { code, message, details? } }`.
 */
export const ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  UNKNOWN_CONTENT: 400,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TENANT_NOT_FOUND: 404,
  NOT_PUBLISHED: 404,
  REVISION_CONFLICT: 409,
  INTERNAL_ERROR: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = ERROR_STATUS[code];
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const errors = {
  validation: (fields: Record<string, string>, message = 'The request is not valid.') =>
    new AppError('VALIDATION_ERROR', message, { fields }),
  unknownContent: (ids: string[]) =>
    new AppError('UNKNOWN_CONTENT', 'Some items do not exist in this company or are archived.', { ids }),
  invalidCredentials: () => new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect.'),
  unauthenticated: () => new AppError('UNAUTHENTICATED', 'You need to sign in.'),
  forbidden: (message = 'You do not have permission to do this.') => new AppError('FORBIDDEN', message),
  notFound: (what = 'Resource') => new AppError('NOT_FOUND', `${what} not found.`),
  tenantNotFound: () => new AppError('TENANT_NOT_FOUND', 'Tenant not found.'),
  notPublished: () => new AppError('NOT_PUBLISHED', 'This tenant has not published a screen yet.'),
  revisionConflict: (currentRevision: number) =>
    new AppError('REVISION_CONFLICT', 'Someone else changed the screen.', { currentRevision }),
};
