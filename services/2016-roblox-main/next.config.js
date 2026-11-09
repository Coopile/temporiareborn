const fs = require('fs');
const path = require('path');
const configPath = path.join(__dirname, 'config.json');
const examplePath = path.join(__dirname, 'config.example.json');
const sourcePath = fs.existsSync(configPath) ? configPath : examplePath;
const config = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const configuredBackend = process.env.BACKEND_URL || process.env.TEMPORIA_BACKEND_URL || config.publicRuntimeConfig?.backend?.baseUrl || 'http://localhost:5000';
// Render build variables have occasionally been entered as "https:/host".
 // Normalize the URL scheme before Next.js validates rewrite destinations.
const backendUrl = String(configuredBackend)
  .trim()
  .replace(/^(https?):\/*/i, '$1://')
  .replace(/\/+$/, '');
const parsedBackendUrl = new URL(backendUrl);
if (!['http:', 'https:'].includes(parsedBackendUrl.protocol) || !parsedBackendUrl.hostname) {
  throw new Error('BACKEND_URL or TEMPORIA_BACKEND_URL must be a valid http:// or https:// backend URL');
}
config.publicRuntimeConfig = config.publicRuntimeConfig || {};
config.publicRuntimeConfig.backend = config.publicRuntimeConfig.backend || {};
config.publicRuntimeConfig.backend.baseUrl = backendUrl;
config.publicRuntimeConfig.backend.apiFormat = `${backendUrl}/apisite/{0}{1}`;
config.publicRuntimeConfig.backend.proxyEnabled = true;
config.publicRuntimeConfig.backend.flags = {
  ...(config.publicRuntimeConfig.backend.flags || {}),
  // Temporia uses the ECSR username/password session, not a .ROBLOSECURITY cookie.
  requireLoginThroughCookie: false,
};

module.exports = {
  reactStrictMode: true,
  serverRuntimeConfig: config.serverRuntimeConfig || { backend: {} },
  publicRuntimeConfig: config.publicRuntimeConfig,
  async redirects() {
    return [
      { source: '/catalog.aspx', destination: '/catalog', permanent: true },
      { source: '/groups/:id/:name', destination: '/My/Groups.aspx?gid=:id', permanent: false },
    ];
  },
  async headers() {
    // This WebPlayer build uses shared WebAssembly memory and worker threads.
    // Scope cross-origin isolation to the player routes, not the whole website.
    return [
      {
        source: '/play/:path*',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
      {
        source: '/webplayer/:path*',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
    ];
  },
  async rewrites() {
    // These Razor pages live on the .NET backend. Run these rewrites before
    // filesystem route resolution so the Next.js 404 page cannot intercept them.
    // Keeping the frontend URL preserves the browser's Temporia session cookies.
    return {
      beforeFiles: [
        { source: '/internal/create-place', destination: `${backendUrl}/internal/create-place` },
        { source: '/internal/place-update', destination: `${backendUrl}/internal/place-update` },
      ],
      afterFiles: [
        // The legacy admin panel is also hosted by the .NET backend.
        { source: '/admin', destination: `${backendUrl}/admin/` },
        { source: '/admin/:path*', destination: `${backendUrl}/admin/:path*` },
        { source: '/admin-api', destination: `${backendUrl}/admin-api` },
        { source: '/admin-api/:path*', destination: `${backendUrl}/admin-api/:path*` },
      ],
      fallback: [],
    };
  },
};
