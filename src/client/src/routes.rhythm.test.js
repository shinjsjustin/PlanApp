import { Navigate } from 'react-router-dom';
import routes from './routes';

test('/rhythm is a replace redirect to /calendar', () => {
    const route = routes.find((r) => r.path === '/rhythm');
    expect(route.element.type).toBe(Navigate);
    expect(route.element.props.to).toBe('/calendar');
    expect(route.element.props.replace).toBe(true);
});
