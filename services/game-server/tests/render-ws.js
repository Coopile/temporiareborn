const ws = require('ws');
const Config = require('../config.json');
const authKey = encodeURIComponent(Config.authorization);
const renderPort = Config.thumbnailWebsocketPort || 3040;
const renderUrl = `ws://127.0.0.1:${renderPort}?key=${authKey}`;
/**
 * @type {ws}
 */
let client;
const setupNewClient = (cmd, commandArgs) => {
    return new Promise((res) => {
        client = new ws(renderUrl);
        console.log('created client');
        client.on('open', () => {
            console.log('on open')
            client.on('message', (msg) => {
                const decoded = JSON.parse(msg.toString());
                // console.log('msg', decoded);
                res(decoded);
            });
            client.send(JSON.stringify({
                command: cmd,
                args: commandArgs,
                id: 'IntegrationTest' + new Date().getTime(),
            }));
        });
        client.on('error', (err) => {
            console.error('[error] [avatar render ws server]', err);
            process.exit(1);
        });
        client.on('close', (n, r) => {
            console.log('client close',n,r)
        })
    })
};

module.exports = async (cmd, data) => {
    return await setupNewClient(cmd, data);
}