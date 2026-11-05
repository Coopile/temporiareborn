const fs = require('fs');
const path = require('path');
const configPath = path.join(__dirname, path.sep + 'config.json');
if (!fs.existsSync(configPath)) {
  throw new Error('Configuration could not be found at location: ' + configPath);
}
const config = JSON.parse(fs.readFileSync(configPath).toString('utf-8'));

let backendUrl = (process.env.BACKEND_URL || config.publicRuntimeConfig?.backend?.baseUrl || 'https://temporia-ecsr-backend.onrender.com').trim();
while (backendUrl.endsWith('/')) backendUrl = backendUrl.slice(0, -1);
let backendOrigin = '';
if (backendUrl) {
  try {
    const parsedBackendUrl = new URL(backendUrl);
    if (parsedBackendUrl.protocol === 'https:' || parsedBackendUrl.protocol === 'http:') {
      backendOrigin = parsedBackendUrl.origin;
    }
  } catch (_) {
    throw new Error('BACKEND_URL must be a valid absolute HTTP(S) URL.');
  }
}

module.exports = {
  reactStrictMode: true,
  serverRuntimeConfig: config.serverRuntimeConfig,
  publicRuntimeConfig: config.publicRuntimeConfig,
  async rewrites() {
    // Keep Razor authentication pages on the public frontend hostname.
    // This preserves the session cookie on the same host as the Next.js app
    // and prevents successful signup/login from navigating to the backend
    // Render hostname.
    if (!backendOrigin) return [];
    return {
      beforeFiles: [
        {
          // Serve the actual ECSR signup form on the frontend host.
          // Its POST response sets the session cookie for this same host;
          // the backend then redirects to the frontend's /home page.
          source: '/auth/signup',
          destination: backendOrigin + '/auth/signup',
        },
        {
          source: '/auth/:path*',
          destination: backendOrigin + '/auth/:path*',
        },
      ],
    };
  },
  async redirects() {
    return [
      {
        source: '/catalog.aspx',
        destination: '/catalog',
        permanent: true,
      },
      /*
      {
        source: '/catalog/:id/:name',
        destination: '/redirect-item?id=:id',
        permanent: false,
      },
       */
      {
        source: '/groups/:id/:name',
        destination: '/My/Groups.aspx?gid=:id',
        permanent: false,
      },
    ]
  },
  webpack: (config, { buildId, dev, isServer, defaultLoaders, webpack }) => {
    return config
  },
}
