'use strict';
/*
 * RCCService2018 SOAP bridge.
 * The JSON passed as ScriptExecution.script is the RCC Thumbnail job descriptor;
 * it is not a Lua program. RCC's internal Avatar.lua receives Settings.Arguments.
 */
const { randomUUID } = require('crypto');

const endpoint = () => {
  const raw = String(process.env.RCC_SERVICE_URL || 'http://127.0.0.1:64989').trim();
  const u = new URL(raw);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('RCC_SERVICE_URL must use HTTP or HTTPS');
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname) && process.env.RCC_ALLOW_REMOTE !== '1') {
    throw new Error('Remote RCC endpoints are disabled');
  }
  return u;
};

const xml = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const unwrap = s => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function soapBody(operation, inner = '') {
  return `<?xml version="1.0" encoding="utf-8"?>` +
    `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:rcc="http://roblox.com/">` +
    `<soap:Body><rcc:${operation}>${inner}</rcc:${operation}></soap:Body></soap:Envelope>`;
}

async function call(operation, inner = '', timeoutMs = 12000) {
  const u = endpoint();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(u, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        // RCCService's SOAP samples use the unquoted SOAPAction value.
        SOAPAction: `http://roblox.com/${operation}`,
        Accept: 'text/xml'
      },
      body: soapBody(operation, inner),
      signal: ctl.signal
    });
    const t = await r.text();
    if (!r.ok) throw new Error(`RCC returned HTTP ${r.status}: ${t.slice(0, 260)}`);
    if (/<(?:\w+:)?Fault\b/i.test(t)) {
      const fault = (t.match(/<(?:\w+:)?faultstring[^>]*>([\s\S]*?)<\/(?:\w+:)?faultstring>/i) || [])[1];
      throw new Error('RCC SOAP fault: ' + unwrap(fault || t).slice(0, 260));
    }
    return t;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`RCC ${operation} request timed out after ${timeoutMs}ms`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function tagValue(xmlText, tagName) {
  const re = new RegExp(`<(?:[\\w.-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?${tagName}>`, 'i');
  return unwrap((xmlText.match(re) || [])[1] || '').trim();
}

function resultString(t) {
  // OpenJobEx returns LuaValue entries. RCC builds vary in namespace prefixes and CDATA usage.
  const candidates = [...t.matchAll(/<(?:[\w.-]+:)?value(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?value>/gi)]
    .map(m => unwrap(m[1]).replace(/[\r\n\t ]/g, ''))
    .filter(Boolean);
  for (const c of candidates) {
    if (c.length > 100 && /^[A-Za-z0-9+/]+={0,2}$/.test(c)) return c;
  }
  const direct = tagValue(t, 'OpenJobExResult').replace(/[\r\n\t ]/g, '');
  if (direct.length > 100 && /^[A-Za-z0-9+/]+={0,2}$/.test(direct)) return direct;
  const rccMessage = tagValue(t, 'message') || tagValue(t, 'error');
  throw new Error('RCC did not return a base64 image.' + (rccMessage ? ` RCC message: ${rccMessage.slice(0, 220)}` : ' Check the RCC console for the Lua/thumbnail job error.'));
}

async function getRccStatus() {
  let ep;
  try { ep = endpoint().origin; } catch (e) {
    return { configured: false, reachable: false, service: 'RCCService2018', message: e.message };
  }
  try {
    // GetStatus is not implemented consistently by every legacy build. GetVersion
    // is the required reachability probe; a failed optional GetStatus must not hide RCC.
    const v = await call('GetVersion', '', 3000);
    let status = '', statusProbeError = '';
    try { status = tagValue(await call('GetStatus', '', 1600), 'GetStatusResult'); }
    catch (e) { statusProbeError = e.message; }
    return {
      configured: true,
      reachable: true,
      service: 'RCCService2018',
      endpoint: ep,
      version: tagValue(v, 'GetVersionResult') || undefined,
      status: status || undefined,
      statusProbeError: statusProbeError || undefined
    };
  } catch (e) {
    return { configured: true, reachable: false, service: 'RCCService2018', endpoint: ep, message: e.message };
  }
}

async function renderAvatar(userId) {
  const id = Number(userId);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('A positive numeric userId is required');
  const base = String(process.env.RCC_PUBLIC_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');
  let baseUrl;
  try { baseUrl = new URL(base); } catch { throw new Error('RCC_PUBLIC_BASE_URL must be a valid URL'); }
  if (!['http:', 'https:'].includes(baseUrl.protocol)) throw new Error('RCC_PUBLIC_BASE_URL must use HTTP or HTTPS');
  if (baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) throw new Error('RCC_PUBLIC_BASE_URL must be an origin only, e.g. http://127.0.0.1:3000');

  const jobId = randomUUID();
  const appearanceUrl = `${baseUrl.origin}/api/rcc/character?userId=${id}`;
  const descriptor = {
    Mode: 'Thumbnail',
    Settings: {
      Type: 'Avatar',
      PlaceId: 0,
      UserId: id,
      // This field is a host name; the full origin (including port) is passed to Avatar.lua below.
      BaseUrl: baseUrl.host,
      MatchmakingContextId: 1,
      // Signature in the bundled 2018 internalscripts/thumbnails/Avatar.lua:
      // characterAppearanceUrl, baseUrl, fileExtension, x, y.
      Arguments: [appearanceUrl, baseUrl.origin, 'PNG', 420, 420]
    },
    Arguments: { MachineAddress: '127.0.0.1' }
  };
  const inner = `<rcc:jobID>${xml(jobId)}</rcc:jobID>` +
    `<rcc:script><rcc:name>Temporia2018Avatar</rcc:name>` +
    `<rcc:script>${xml(JSON.stringify(descriptor))}</rcc:script>` +
    `<rcc:arguments></rcc:arguments></rcc:script>`;

  try {
    const response = await call('OpenJobEx', inner, 90000);
    const b64 = resultString(response);
    const image = Buffer.from(b64, 'base64');
    if (image.length < 8 || image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error(`RCC returned ${image.length} bytes, but the response is not a PNG image`);
    }
    return image;
  } catch (e) {
    throw new Error(`RCC Avatar thumbnail job failed for user ${id}: ${e.message}`);
  } finally {
    call('CloseJob', `<rcc:jobID>${xml(jobId)}</rcc:jobID>`, 2500).catch(() => {});
  }
}

module.exports = { getRccStatus, renderAvatar };
