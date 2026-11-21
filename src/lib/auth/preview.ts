/**
 * OAuth settings for deployments outside the Grok preview environment.
 *
 * Do not commit client credentials. Configure GROK_AUTH_CLIENT_ID and
 * GROK_AUTH_CLIENT_SECRET as server-side environment variables in the
 * deployment provider. Without them, federated sign-in remains unconfigured.
 */
export const PREVIEW_CLIENT_ID = "";
export const PREVIEW_CLIENT_SECRET = "";

/** The shared auth broker issuer (OIDC discovery lives under it). */
export const GROK_ISSUER_DEFAULT = "https://auth.grok.me";

/** Host patterns accepted by the original Grok live-preview integration. */
export const PREVIEW_ALLOWED_HOSTS = ["*.grok-sandbox.com"] as const;
