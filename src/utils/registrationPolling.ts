export type RegistrationPollStatus = 'unknown' | 'pending' | 'timeout' | 'granted' | 'denied';

/** Delay between two checks while the Freebox waits for the user. */
export const REGISTRATION_POLL_INTERVAL_MS = 1000;
/** Delay after a failed check (box unreachable, error page...). */
export const REGISTRATION_RETRY_DELAY_MS = 2000;
/** Consecutive failed checks before giving up (~1 min at the retry delay). */
export const MAX_REGISTRATION_POLL_FAILURES = 30;

export type RegistrationPollStep =
  | { action: 'poll'; delayMs: number; failures: number }
  | { action: 'granted' }
  | { action: 'stop'; error: string };

/**
 * Decides what to do after one registration status check.
 * `status` is null when the check itself failed: a single transient error
 * (the box sometimes answers with a 502 page while its LCD prompt is shown)
 * must not stop the polling, or the grant is never seen.
 */
export function nextRegistrationStep(
  status: RegistrationPollStatus | null,
  failures: number
): RegistrationPollStep {
  if (status === null) {
    const next = failures + 1;
    if (next >= MAX_REGISTRATION_POLL_FAILURES) {
      return {
        action: 'stop',
        error: "Impossible de vérifier l'autorisation auprès de la Freebox. Si vous l'avez validée, cliquez sur « Se connecter »."
      };
    }
    return { action: 'poll', delayMs: REGISTRATION_RETRY_DELAY_MS, failures: next };
  }
  switch (status) {
    case 'granted':
      return { action: 'granted' };
    case 'pending':
      return { action: 'poll', delayMs: REGISTRATION_POLL_INTERVAL_MS, failures: 0 };
    case 'denied':
      return { action: 'stop', error: 'Autorisation refusée sur la Freebox' };
    case 'timeout':
      return { action: 'stop', error: "Délai dépassé : la demande n'a pas été validée à temps sur la Freebox" };
    default:
      return { action: 'stop', error: "Demande d'autorisation inconnue de la Freebox : relancez l'enregistrement" };
  }
}
