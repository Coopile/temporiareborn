const fs = require('fs');
const path = require('path');
const configPath = path.join(__dirname, 'config.json');
const examplePath = path.join(__dirname, 'config.example.json');
const sourcePath = fs.existsSync(configPath) ? configPath : examplePath;
const config = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const backendUrl = (process.env.TEMPORIA_BACKEND_URL || config.publicRuntimeConfig.backend.baseUrl || 'http://localhost:5000').replace(/\/$/, '');
config.publicRuntimeConfig.backend.baseUrl = backendUrl;
config.publicRuntimeConfig.backend.apiFormat = `${backendUrl}/apisite/{0}{1}`;
config.publicRuntimeConfig.backend.proxyEnabled = true;
config.publicRuntimeConfig.backend.flags = {
  ...(config.publicRuntimeConfig.backend.flags || {}),
  // ECSR username/password auth. Never ask users for another site's security cookie.
  requireLoginThroughCookie: false,
};

module.exports = {
  reactStrictMode: true,
  serverRuntimeConfig: config.serverRuntimeConfig || { backend: {} },
  publicRuntimeConfig: config.publicRuntimeConfig,
  async rewrites() {
    return [
      // Keep ECSR Razor auth pages on the frontend origin so session cookies remain first-party.
      { source: '/Auth/:path*', destination: `${backendUrl}/Auth/:path*` },
      { source: '/auth/:path*', destination: `${backendUrl}/Auth/:path*` },
    ];
  },
  async redirects() {
    return [
      { source: '/catalog.aspx', destination: '/catalog', permanent: true },
      { source: '/groups/:id/:name', destination: '/My/Groups.aspx?gid=:id', permanent: false },
    ];
  },
};
