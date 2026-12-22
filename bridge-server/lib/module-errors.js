/**
 * HTTP statuses for refusals the module answers with.
 *
 * SocketMessageHandler.createErrorResponse sends `error: 'Unauthorized'` for a
 * rejected API key and `error: 'Forbidden'` when the answering user's role or
 * document permission is too low; FoundrySocketClient.handleApiResponse puts
 * that string in `error.code`. 'Not Logged In' comes from the bridge itself:
 * Foundry has no login for it, so the module would never see the request.
 */

export const NOT_LOGGED_IN = 'Not Logged In';

const REFUSAL_STATUS = {
  Unauthorized: 401,
  Forbidden: 403,
  [NOT_LOGGED_IN]: 503
};

/**
 * Answer a module refusal with its HTTP status.
 * @returns {boolean} true when the response was sent
 */
export function sendModuleRefusal(res, error) {
  const status = REFUSAL_STATUS[error?.code];
  if (!status) return false;
  res.status(status).json({
    success: false,
    error: error.code,
    message: error.message
  });
  return true;
}

/**
 * Answer the module's 'Validation Error' (bad input, such as a limit above
 * 100 or a regex the module refuses) with 400 Bad Request.
 * @returns {boolean} true when the response was sent
 */
export function sendValidationError(res, error) {
  if (error?.code !== 'Validation Error') return false;
  res.status(400).json({
    success: false,
    error: 'Bad Request',
    message: error.message
  });
  return true;
}
