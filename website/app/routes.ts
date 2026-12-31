import { type RouteConfig, route } from '@react-router/dev/routes';
import { flatRoutes } from '@react-router/fs-routes';

const routes = await flatRoutes();
if (process.env.NODE_ENV === 'development') {
	routes.push(
		route('fonts/:id/pairings', 'features/pairings/family-route.tsx'),
	);
}
export default routes satisfies RouteConfig;
