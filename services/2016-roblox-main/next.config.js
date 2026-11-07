const fs = require('fs');
const path = require('path');
const configPath = path.join(__dirname, 'config.json');
const examplePath = path.join(__dirname, 'config.example.json');
const sourcePath = fs.existsSync(configPath) ? configPath : examplePath;
const config = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const configuredBackend = process.env.BACKEND_URL || process.env.TEMPORIA_BACKEND_URL || config.publicRuntimeConfig?.backend?.baseUrl || 'http://localhost:5000';
const backendUrl = String(configuredBackend).trim().replace(/\/+$/, '');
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
};
