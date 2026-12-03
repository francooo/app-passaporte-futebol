/**
 * Erro de domínio com status HTTP: as rotas (withUser/withModerator) o convertem no ApiError
 * que o web e o app já sabem mostrar. Use para regras de negócio (não encontrado, limite, validação).
 */
export class AppError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413 | 429,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}
