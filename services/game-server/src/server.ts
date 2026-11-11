import conf from './helpers/Config';
import CommandHandler from './controllers';
let handle = new CommandHandler();
import express = require('express');
import axiosStatic from 'axios';
import * as models from './models';
import * as HTTPExceptions from 'ts-httpexceptions';
import * as WSLib from 'ws';
import {getUploadCallbacks} from './rendering';

// WS - used for rendering
const ws = new WSLib.Server({
	port: conf.thumbnailWebsocketPort || 3040,
});
// Express
const app = express();
app.use(express.text({ limit: '250mb' }));
app.use(express.json());

// RCC's InsertService/ContentProvider cannot attach Temporia's bot-auth header for asset delivery.
// Keep the proxy on loopback and let this manager add the privileged header.
app.use(async (req, res, next) => {
	const isTemporiaAssetRequest = /^\/asset(?:\/.*)?$/i.test(req.path);
	if (!isTemporiaAssetRequest) return next();

	const remoteAddress = req.socket.remoteAddress || '';
	if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress)) {
		return res.status(403).send('Local RCC asset proxy only').end();
	}
	if (req.method !== 'GET' && req.method !== 'HEAD') {
		return res.status(405).send('Method not allowed').end();
	}

	try {
		if (!req.originalUrl.startsWith('/') || req.originalUrl.startsWith('//')) {
			return res.status(400).send('Invalid asset path').end();
		}
		let upstreamUrl = new URL(req.originalUrl, conf.baseUrl);
		const temporiaOrigin = new URL(conf.baseUrl).origin;
		if (upstreamUrl.origin !== temporiaOrigin) {
			return res.status(400).send('Invalid asset host').end();
		}
		let upstream: any;
		for (let redirectCount = 0; redirectCount <= 4; redirectCount++) {
			upstream = await axiosStatic.request({
				method: req.method,
				url: upstreamUrl.toString(),
				responseType: 'arraybuffer',
				headers: {
					'bot-auth': conf.websiteBotAuth,
					'user-agent': 'TemporiaRCC/1.0',
					'requester': 'server',
					'accept': req.headers.accept || '*/*',
				},
				timeout: 60000,
				maxRedirects: 0,
				validateStatus: () => true,
			});
			const location = upstream.headers['location'];
			if (upstream.status < 300 || upstream.status >= 400 || !location) break;
			const nextUrl = new URL(location, upstreamUrl);
			// Never forward the private bot-auth secret to a non-Temporia host.
			if (nextUrl.origin !== temporiaOrigin) {
				return res.status(404).send('Asset is not hosted by Temporia').end();
			}
			upstreamUrl = nextUrl;
		}
		if (!upstream || (upstream.status >= 300 && upstream.status < 400 && upstream.headers['location'])) {
			return res.status(502).send('Too many Temporia asset redirects').end();
		}
		res.status(upstream.status);
		const contentType = upstream.headers['content-type'];
		if (contentType) res.setHeader('Content-Type', contentType);
		const cacheControl = upstream.headers['cache-control'];
		if (cacheControl) res.setHeader('Cache-Control', cacheControl);
		return res.end(Buffer.from(upstream.data || []));
	} catch (error) {
		console.error('[RCCAssetProxy] Temporia asset request failed:', error.message);
		return res.status(502).send('Temporia asset service unavailable').end();
	}
});

app.use((req, res, next) => {
	console.log('[AUTH] [' + req.method +']', req.url);
	if (req.url === '/api/upload-thumbnail-v1') {
		console.log('[info] skip auth for thumbnailer');
		return next();
	}
	if (req.headers['roblox-server-authorization'] !== conf.authorization) {
		console.error('bad auth')
		return res.status(500).send('Internal server error').end();
	}
	next();
});

app.post('/api/public-method', (req, res, next) => {
	const b = req.body;
	console.log('[' + req.method + '] ' + req.url + ' - ' + b.method);
	// @ts-ignore
	const f = handle[b.method];
	if (typeof f === 'function') {
		const c = f.apply(handle, b.arguments);
		if (typeof c === 'object' && c.then) {
			(c as Promise<any>).then((result) => {
				res.status(200).json(result).end();
			}).catch(e => {
				console.error('[error] error handling method', b.method, e);
				res.status(500).json({ success: false }).end();
			})
		} else {
			res.status(200).json(c).end();
		}
	} else {
		res.status(404).json({ success: false, message: 'NotFound' }).end();
	}
});

app.post('/api/upload-thumbnail-v1', (req, res, next) => {
	console.log('[info] upload-thumbnail start');
	try {
		if (req.body) {
			const js = JSON.parse(req.body);
			if (js['accessKey'] === conf.authorization) {
				const key = js['jobId'];
				const callbacks = getUploadCallbacks()[key];
				handle.removeFromRunningJobs(key);
				if (callbacks) {
					console.log("notifying", callbacks.length, 'subscribers')
					for (const item of callbacks) {
						item(js);
					}
					delete getUploadCallbacks()[key];
					return res.status(200).send({
						success: true,
					}).end();
				} else {
					console.error('[warning] no job id callback for', key);
				}
			} else {
				console.log('bad key', js);
			}
		}
	} catch (e) {
		console.error(e);
	}
	res.status(503).send('Unavailable').end();
});

export default () => {
	// Express
	app.listen(conf.port, '127.0.0.1', () => {
		console.log(`[info] express listening on 127.0.0.1:`, conf.port)
	});
	// Ws
	console.log('[info] ws server listening on port', (conf.thumbnailWebsocketPort || 3040));
}

const onMessage = async (data: string) => {
	let cmd = JSON.parse(data.toString()) as models.Command;
	console.log('[info] ' + cmd.command)
	// @ts-ignore
	if (typeof handle[cmd.command] !== 'function') {
		console.log('[err] sending 404 for invalidCommand: ' + cmd.command)
		return {
			status: 404,
			code: 'InvalidCommand',
			id: cmd.id,
		};
	}
	try {
		// @ts-ignore
		let results = await handle[cmd.command](...cmd.args);
		return {
			status: 200,
			data: results,
			id: cmd.id,
		}
	} catch (err) {
		if (err instanceof HTTPExceptions.Exception && err! instanceof HTTPExceptions.InternalServerError) {
			return {
				status: err.status,
				code: err.message,
				errorDetails: err,
				id: cmd.id,
			}
		}
		console.error('[error] [ws handle try/catch]', err);
		return {
			status: 500,
			code: 'InternalServerError',
			errorDetails: err,
			id: cmd.id,
		};
	}
}

ws.on('connection', (c, req) => {
	console.log('[info] new connection');
	let url = req.url;
	if (!url) {
		console.log('[info] closing bad conn due to no url')
		return c.close();
	}
	let q = url.indexOf('?');
	if (q === -1) {
		console.log('[info] closing bad conn due to no query param');
		return c.close();
	}
	let d = new URLSearchParams(url.slice(q));
	let key = d.get('key');
	if (!key) {
		console.log('[info] closing bad conn due to no key');
		return c.close();
	}
	if (key !== conf.authorization) {
		console.log('[info] closing bad conn due to non-matching key');
		return c.close();
	}
	c.on('message', async (data) => {
		onMessage(data.toString()).then(result => {
			c.send(JSON.stringify(result))
		})
	})
	c.on('close', () => {
		console.log('[info] closed connection');
	});
});