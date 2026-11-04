import axios from 'axios';
import getConfig from 'next/config';
import { getBaseUrl } from '../../lib/request';

// The proxy is intentionally restricted to the configured backend origin.
// Comparing only the registrable domain would allow unrelated onrender.com
// services (or other sibling subdomains) to be proxied.
const UrlUtilities = {
  isSafe: (rawUrl) => {
    if (typeof rawUrl !== 'string' || rawUrl.length === 0) return false;

    try {
      const target = new URL(rawUrl);
      const base = new URL(getBaseUrl());

      if (!['http:', 'https:'].includes(target.protocol)) return false;
      if (!['http:', 'https:'].includes(base.protocol)) return false;
      if (target.username || target.password) return false;

      return target.origin === base.origin;
    } catch (_) {
      return false;
    }
  },
};

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

const actualHandler = async (req, res) => {
  const config = getConfig();
  const backendConfig = config.publicRuntimeConfig.backend || {};
  const fullUrl = req.query.url;

  if (backendConfig.proxyEnabled !== true) {
    return res.status(404).json({ success: false, message: 'Proxy is disabled' });
  }

  if (!UrlUtilities.isSafe(fullUrl)) {
    return res.status(400).json({ success: false, message: 'Invalid backend URL' });
  }

  const allowedMethods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
  if (!allowedMethods.has(req.method)) {
    res.setHeader('Allow', Array.from(allowedMethods).join(', '));
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  try {
    const requestHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey === 'host' ||
        lowerKey === 'content-length' ||
        lowerKey === 'accept-encoding' ||
        HOP_BY_HOP_HEADERS.has(lowerKey)
      ) {
        continue;
      }
      requestHeaders[lowerKey] = value;
    }

    const authorization = config.serverRuntimeConfig?.backend?.authorization;
    if (typeof authorization === 'string' && authorization.length > 0) {
      const headerName = config.serverRuntimeConfig.backend.authorizationHeader || 'authorization';
      requestHeaders[headerName.toLowerCase()] = authorization;
    }

    const result = await axios.request({
      method: req.method,
      url: fullUrl,
      data: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body,
      headers: requestHeaders,
      maxRedirects: 0,
      timeout: 30000,
      validateStatus: () => true,
    });

    // Axios decompresses response bodies automatically. Do not forward
    // content-encoding/content-length or hop-by-hop headers from upstream.
    for (const [key, value] of Object.entries(result.headers)) {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey === 'content-encoding' ||
        lowerKey === 'content-length' ||
        HOP_BY_HOP_HEADERS.has(lowerKey)
      ) {
        continue;
      }

      if (lowerKey === 'set-cookie') {
        const cookies = Array.isArray(value) ? value : [value];
        // Upstream may still emit the original Roblox cookie domain. Removing
        // Domain makes it a host-only cookie on the Temporia frontend domain.
        res.setHeader('Set-Cookie', cookies.map(cookie =>
          String(cookie).replace(/;\\s*domain=[^;]*/ig, '')
        ));
      } else {
        res.setHeader(key, value);
      }
    }

    return res.status(result.status).send(result.data);
  } catch (error) {
    const status = error.code === 'ECONNABORTED' ? 504 : 502;
    console.error('[backend proxy] Request failed:', error.message);
    return res.status(status).json({
      success: false,
      message: status === 504 ? 'Backend request timed out' : 'Backend is unavailable',
    });
  }
};

export default async function handler(req, res) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return actualHandler(req, res);
  }

  const chunks = [];
  try {
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    req.body = Buffer.concat(chunks);
    return actualHandler(req, res);
  } catch (error) {
    console.error('[backend proxy] Failed to read request body:', error.message);
    return res.status(400).json({ success: false, message: 'Invalid request body' });
  }
}

export const config = {
  api: {
    bodyParser: false,
  },
};

export {
  UrlUtilities,
};
