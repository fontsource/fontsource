import classes from './MethodBadge.module.css';

export function MethodBadge({ method }: { method: string }) {
	return (
		<span className={classes.badge} data-method={method}>
			{method}
		</span>
	);
}
