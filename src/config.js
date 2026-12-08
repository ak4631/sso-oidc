const PORTS = [3001, 3002, 3003, 3004];

/** Builds the settings for the four apps from environment variables. */
export function loadApps(env = process.env) {
  const issuer = env.OIDC_ISSUER || 'http://localhost:8080/realms/onesso';

  return PORTS.map((port, index) => {
    const number = index + 1;
    return {
      id: `app${number}`,
      name: `App ${number}`,
      port,
      baseUrl: `http://localhost:${port}`,
      issuer,
      clientId: env[`APP${number}_CLIENT_ID`] || `app${number}`,
      clientSecret: env[`APP${number}_CLIENT_SECRET`] || '',
    };
  });
}
