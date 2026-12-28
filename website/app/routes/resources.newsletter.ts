import type { ActionFunctionArgs } from 'react-router';

import { requestSubscription } from '@/newsletter/signup.server';
import { cloudflareContext } from '@/utils/cloudflare-context';

export const action = ({ request, context }: ActionFunctionArgs) =>
	requestSubscription(request, context.get(cloudflareContext).env);
