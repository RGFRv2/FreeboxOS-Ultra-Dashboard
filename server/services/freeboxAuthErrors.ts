import { createError, type ApiError } from '../middleware/errorHandler.js';

/**
 * Maps a failed Freebox authorization/login call to an API error the user can
 * act on. Without this, every failure reached the browser as a bare
 * "Internal server error" (5xx messages are masked by errorHandler).
 */
export function freeboxAuthError(
  errorCode: string | undefined,
  msg: string | undefined,
  fallback: string
): ApiError {
  switch (errorCode) {
    case 'pending_token':
      return createError(
        "Autorisation en attente : validez l'application sur l'écran de la Freebox, puis cliquez sur « Se connecter ».",
        409,
        'PENDING_TOKEN'
      );
    case 'invalid_token':
      // Wording keeps "invalid_token" so the login modal offers the reset button
      return createError(
        "Jeton d'application refusé par la Freebox (invalid_token) : réinitialisez l'enregistrement.",
        401,
        'INVALID_TOKEN'
      );
    case 'denied_from_external_ip':
      return createError(
        "La Freebox refuse cette connexion depuis l'extérieur de son réseau local.",
        403,
        'DENIED_FROM_EXTERNAL_IP'
      );
    case 'ratelimited':
      return createError('Trop de tentatives : patientez un instant avant de réessayer.', 429, 'RATELIMITED');
    case 'request_failed':
    case 'invalid_response': {
      // Transient (box unreachable, timeout, HTML error page): safe to retry
      const error = createError(
        'Freebox injoignable ou réponse invalide, réessayez dans un instant.',
        503,
        'FREEBOX_UNAVAILABLE'
      );
      error.expose = true;
      return error;
    }
    default:
      return createError(msg || fallback, 500, errorCode || 'FREEBOX_ERROR');
  }
}
