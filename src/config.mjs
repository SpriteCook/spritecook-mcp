/**
 * Shared configuration for the SpriteCook CLI.
 */

/** Get the API base URL (env override for local dev/testing) */
export function getApiBase() {
  return process.env.SPRITECOOK_API_URL || 'https://api.spritecook.ai';
}

/** Get the MCP server URL */
export function getMcpUrl() {
  return `${getApiBase()}/mcp/`;
}

/** Get the OAuth-enabled MCP URL used by hosts that manage OAuth themselves. */
export function getMcpOAuthUrl() {
  return `${getApiBase()}/mcp/oauth`;
}

/**
 * Base URL for browser sign-in endpoints.
 *
 * Defaults to https://mcp.spritecook.ai. For local development it follows
 * SPRITECOOK_MCP_URL, then SPRITECOOK_API_URL.
 */
export function getMcpOAuthBase() {
  return (
    process.env.SPRITECOOK_MCP_URL
    || process.env.SPRITECOOK_API_URL
    || 'https://mcp.spritecook.ai'
  ).replace(/\/+$/, '');
}

/** Claude Code connects with browser sign-in on the Claude OAuth endpoint. */
export function getClaudeCodeMcpUrl() {
  return `${getMcpOAuthBase()}/mcp/claude`;
}
