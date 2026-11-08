import axios from 'axios';
const baseUrl: string = '/admin-api/api/';
let goodCsrf = '';
const client = axios.create({
	baseURL: baseUrl,
	maxRedirects: 0,
});
client.interceptors.request.use(ok => {
	if (!ok.headers) {
		ok.headers = {};
	}
	ok.headers['x-csrf-token'] = goodCsrf;
	return ok;
})
client.interceptors.response.use(undefined, (e) => {
	if (e.isAxiosError && e.response && e.response.headers) {
		if (e.response.headers['x-csrf-token']) {
			goodCsrf = e.response.headers['x-csrf-token'];
			return client.request(e.config);
		}
        if (typeof e.response.data === 'string') {
            const message = e.response.data.trim();
            if (message) e.message = message.slice(0, 1200);
        } else if (e.response.data && typeof e.response.data === 'object') {
            const body = e.response.data;
            if (Array.isArray(body.errors) && body.errors.length) {
                const first = body.errors[0];
                const msg = first && (first.message || first.title || first.code);
                if (msg === 'Unauthorized') {
                    e.message = 'You do not have the proper permissions to perform this action.';
                } else if (msg) {
                    e.message = String(msg);
                }
            } else if (body.message || body.title || body.error) {
                e.message = String(body.message || body.title || body.error);
            } else {
                try {
                    const details = JSON.stringify(body);
                    if (details && details !== '{}') e.message = details.slice(0, 1200);
                } catch (_) {
                    // Keep Axios' status message if the response cannot be formatted.
                }
            }
        }
	}

	return Promise.reject(e);
})
export default client;