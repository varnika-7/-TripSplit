export function errorMessage(error: unknown): string {
  if (error instanceof Error || (
    typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
  )) return String(error.message);
  return typeof error === 'string' ? error : 'An unexpected error occurred.';
}

export function isConnectionError(error: unknown): boolean {
  return /fetch|network|timeout|connection|gateway|temporar|^offline$/i.test(errorMessage(error));
}
