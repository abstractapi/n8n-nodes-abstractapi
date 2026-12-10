import type {
	IExecuteFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError, sleep } from 'n8n-workflow';

import { version } from '../../package.json';
import { checkItem, type ApiAnswer } from './check';
import { PRODUCTS, productOf, simplify, type ProductId } from './products';

/**
 * Programmatic, not declarative: each item needs our refusal codes read from the API's error body
 * (a whitelist and a bad input share one code), a 429 retried after its `Retry-After`, and an input
 * check that saves a request. Routing and `postReceive` cannot express the retry.
 */

/** A call that takes 20 s will not answer. */
const TIMEOUT_MS = 20_000;

/** The parameter that holds the item, per resource. */
const ITEM_PARAMETER: Record<ProductId, string> = {
	email: 'email',
	phone: 'phoneNumber',
	ip: 'ipAddress',
};

function checkOperation(resource: ProductId, action: string, description: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [{ name: 'Check', value: 'check', action, description }],
		default: 'check',
	};
}

export class AbstractApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Abstract API',
		name: 'abstractApi',
		icon: { light: 'file:abstractapi.svg', dark: 'file:abstractapi.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Check email addresses, phone numbers and IP addresses with Abstract API',
		defaults: { name: 'Abstract API' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: PRODUCTS.email.credentialName,
				required: true,
				displayOptions: { show: { resource: ['email'] } },
			},
			{
				name: PRODUCTS.phone.credentialName,
				required: true,
				displayOptions: { show: { resource: ['phone'] } },
			},
			{
				name: PRODUCTS.ip.credentialName,
				required: true,
				displayOptions: { show: { resource: ['ip'] } },
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Email Intelligence', value: 'email' },
					{ name: 'IP Intelligence', value: 'ip' },
					{ name: 'Phone Intelligence', value: 'phone' },
				],
				default: 'email',
			},
			checkOperation(
				'email',
				'Check an email address',
				'Check an email address for deliverability, quality and risk',
			),
			checkOperation(
				'phone',
				'Check a phone number',
				'Check a phone number for validity, carrier, line type and risk',
			),
			checkOperation(
				'ip',
				'Check an IP address',
				'Check an IP address for location, network, company and VPN, proxy or Tor use',
			),
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['email'], operation: ['check'] } },
				description: 'The email address to check',
			},
			{
				displayName: 'Phone Number',
				name: 'phoneNumber',
				type: 'string',
				placeholder: '+14154582468',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['phone'], operation: ['check'] } },
				description:
					'The phone number to check, best with its country code. Spaces, dashes, dots and parentheses are fine.',
			},
			{
				displayName: 'IP Address',
				name: 'ipAddress',
				type: 'string',
				placeholder: '166.171.248.255',
				required: true,
				default: '',
				displayOptions: { show: { resource: ['ip'], operation: ['check'] } },
				description: 'The IPv4 or IPv6 address to check',
			},
			{
				displayName: 'Simplify',
				name: 'simplify',
				type: 'boolean',
				default: true,
				description:
					'Whether to return only the main fields under flat keys instead of the full answer',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			const resource = this.getNodeParameter('resource', i) as ProductId;
			const product = productOf(resource);
			const item = String(this.getNodeParameter(ITEM_PARAMETER[resource], i, '')).trim();
			const simplified = this.getNodeParameter('simplify', i, true) as boolean;

			const send = async (value: string): Promise<ApiAnswer> => {
				const options: IHttpRequestOptions = {
					method: 'GET',
					url: product.url,
					qs: { [product.param]: value },
					headers: {
						Accept: 'application/json',
						'User-Agent': `abstractapi-n8n-node/${version}`,
						'X-Abstract-Source': 'n8n',
					},
					json: true,
					timeout: TIMEOUT_MS,
					returnFullResponse: true,
					ignoreHttpStatusErrors: true,
				};
				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					product.credentialName,
					options,
				)) as IN8nHttpFullResponse;
				return {
					statusCode: response.statusCode,
					headers: response.headers as Record<string, unknown>,
					body: response.body,
				};
			};

			const result = await checkItem(product, item, send, sleep);

			if (result.ok) {
				returnData.push({
					json: (simplified ? simplify(product, result.data) : result.data) as JsonObject,
					pairedItem: { item: i },
				});
				continue;
			}

			const { code, message, httpCode } = result.refusal;
			if (this.continueOnFail()) {
				returnData.push({
					json: { error: message, code, input: item },
					pairedItem: { item: i },
				});
				continue;
			}
			if (httpCode === undefined)
				throw new NodeOperationError(this.getNode(), message, { itemIndex: i });
			throw new NodeApiError(
				this.getNode(),
				{ code, message },
				{ message, httpCode: String(httpCode), itemIndex: i },
			);
		}

		return [returnData];
	}
}
