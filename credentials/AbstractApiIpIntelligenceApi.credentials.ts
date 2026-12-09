import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class AbstractApiIpIntelligenceApi implements ICredentialType {
	name = 'abstractApiIpIntelligenceApi';

	displayName = 'Abstract API IP Intelligence API';

	icon: Icon = {
		light: 'file:../nodes/AbstractApi/abstractapi.svg',
		dark: 'file:../nodes/AbstractApi/abstractapi.dark.svg',
	};

	documentationUrl = 'https://docs.abstractapi.com/api/ip-intelligence';

	properties: INodeProperties[] = [
		{
			displayName:
				'Copy your IP Intelligence API key from the Abstract API dashboard at app.abstractapi.com. Testing this credential checks an IP address, which uses one request on your plan.',
			name: 'notice',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
		},
	];

	// In a header, not the query string: the key stays out of URLs and their logs.
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// The test is one real check, so it uses one request on the plan.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://ip-intelligence.abstractapi.com/v1/',
			url: '',
			qs: { ip_address: '166.171.248.255' },
			headers: { 'X-Abstract-Source': 'n8n' },
		},
	};
}
