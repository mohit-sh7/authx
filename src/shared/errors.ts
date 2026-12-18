export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;

  constructor(code: string, statusCode = 400, message?: string) {
    super(message ?? code);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function serviceError(code: string, statusCode = 400): AppError {
  return new AppError(code, statusCode);
}
