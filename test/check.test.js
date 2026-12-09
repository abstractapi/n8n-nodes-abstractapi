// Runs against the built package (`npm test` builds first), with the transport faked: no network.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NodeApiError } = require('n8n-workflow');

const { checkItem, MAX_TRIES } = require('../dist/nodes/AbstractApi/check.js');
const { PRODUCTS, simplify } = require('../dist/nodes/AbstractApi/products.js');

const email = PRODUCTS.email;
const ip = PRODUCTS.ip;
const noWait = async () => {};

/** A transport that gives back `answers` in order, and records each item it was sent. */
function fake(...answers) {
	const sent = [];
	const send = async (item) => {
		sent.push(item);
		const answer = answers.shift();
		if (answer instanceof Error) throw answer;
		return answer;
	};
	return { send, sent };
}

const answer = (statusCode, body, headers = {}) => ({ statusCode, body, headers });
const apiError = (code, details) => ({ error: { code, message: 'ignored', details } });

test('a 200 gives the answer as is', async () => {
	const { send, sent } = fake(answer(200, { email_address: 'a@b.co' }));
	const result = await checkItem(email, 'a@b.co', send, noWait);
	assert.deepEqual(result, { ok: true, data: { email_address: 'a@b.co' } });
	assert.deepEqual(sent, ['a@b.co']);
});

test('an empty or overlong item is refused without a request', async () => {
	for (const item of ['', 'x'.repeat(ip.maxItemLength + 1)]) {
		const { send, sent } = fake();
		const result = await checkItem(ip, item, send, noWait);
		assert.equal(result.refusal.code, 'invalid_input');
		assert.equal(result.refusal.httpCode, undefined);
		assert.deepEqual(sent, []);
	}
});

test('a 429 is retried after Retry-After, then succeeds', async () => {
	const waits = [];
	const { send, sent } = fake(
		answer(429, apiError('too_many_requests'), { 'retry-after': '2' }),
		answer(200, { ip_address: '1.1.1.1' }),
	);
	const result = await checkItem(ip, '1.1.1.1', send, async (ms) => waits.push(ms));
	assert.equal(result.ok, true);
	assert.deepEqual(waits, [2000]);
	assert.equal(sent.length, 2);
});

test('a 429 that keeps coming ends after the last try', async () => {
	const answers = Array.from({ length: MAX_TRIES }, () => answer(429, undefined));
	const { send, sent } = fake(...answers);
	const result = await checkItem(ip, '1.1.1.1', send, noWait);
	assert.equal(result.refusal.code, 'too_many_requests');
	assert.equal(sent.length, MAX_TRIES);
});

test('a Retry-After longer than a minute is not waited for', async () => {
	const { send, sent } = fake(answer(429, undefined, { 'Retry-After': '3600' }));
	const result = await checkItem(ip, '1.1.1.1', send, noWait);
	assert.equal(result.refusal.code, 'too_many_requests');
	assert.equal(sent.length, 1);
});

test('a 429 with a quota code is a quota refusal, not a retry', async () => {
	const { send, sent } = fake(answer(429, apiError('quota_reached')));
	const result = await checkItem(email, 'a@b.co', send, noWait);
	assert.equal(result.refusal.code, 'quota_reached');
	assert.equal(sent.length, 1);
});

test('each API code maps to our code', async () => {
	const cases = [
		[401, apiError('unauthorized'), 'unauthorized'],
		[422, apiError('PLAN_LIMIT_REACHED'), 'plan_limit_reached'],
		[402, apiError('payment_required'), 'payment_required'],
		[400, apiError('validation_error', { email: ['Invalid.'] }), 'validation_error'],
		[
			400,
			apiError('validation_error', { origin: ['Not allowed by domain whitelisting.'] }),
			'key_whitelist',
		],
		[
			400,
			apiError('validation_error', { ip_address: ['Not allowed by IP whitelisting.'] }),
			'key_whitelist',
		],
		[500, '<html>', 'http_500'],
	];
	for (const [status, body, code] of cases) {
		const { send } = fake(answer(status, body));
		const result = await checkItem(email, 'a@b.co', send, noWait);
		assert.equal(result.refusal.code, code, `${status} ${JSON.stringify(body)}`);
		assert.equal(result.refusal.httpCode, status);
	}
});

test('a refusal never repeats the API key or the API body', async () => {
	const { send } = fake(answer(401, apiError('unauthorized')));
	const result = await checkItem(email, 'a@b.co', send, noWait);
	assert.doesNotMatch(result.refusal.message, /ignored/);
	assert.match(result.refusal.message, /Abstract API Email Intelligence credential/);
});

test('a transport error is a network refusal, also once n8n wraps it', async () => {
	const node = {
		id: '1',
		name: 'Abstract API',
		type: 'abstractApi',
		typeVersion: 1,
		position: [0, 0],
		parameters: {},
	};
	const transport = (message, code) => Object.assign(new Error(message), { code });
	const cases = [
		[transport('timeout of 20000ms exceeded', 'ECONNABORTED'), /did not answer in time/],
		[transport('connect ETIMEDOUT 1.2.3.4:443', 'ETIMEDOUT'), /did not answer in time/],
		[transport('getaddrinfo ENOTFOUND host', 'ENOTFOUND'), /Could not reach/],
		[transport('socket hang up', 'ECONNRESET'), /Could not reach/],
	];
	for (const [error, text] of cases) {
		// The raw error, and the NodeApiError that n8n's httpRequestWithAuthentication throws instead.
		for (const thrown of [error, new NodeApiError(node, error)]) {
			const { send } = fake(thrown);
			const result = await checkItem(email, 'a@b.co', send, noWait);
			assert.equal(result.refusal.code, 'network_error');
			assert.match(result.refusal.message, text, `${thrown.constructor.name}: ${thrown.message}`);
		}
	}
});

test('simplify picks the main fields under flat keys, null when missing', () => {
	const out = simplify(ip, {
		ip_address: '1.1.1.1',
		location: { city: 'Sydney', country: 'Australia' },
		security: { is_vpn: false },
	});
	assert.equal(out.ip_address, '1.1.1.1');
	assert.equal(out.city, 'Sydney');
	assert.equal(out.is_vpn, false);
	assert.equal(out.region, null);
	assert.equal(out.company, null);
	assert.deepEqual(
		Object.keys(out),
		ip.simplified.map((f) => f.key),
	);
});
