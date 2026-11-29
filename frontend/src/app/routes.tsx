import { Navigate, type RouteObject } from 'react-router';
import { Layout } from './Layout';
import { NotFound, RouteError } from './RouteError';

/** Every route from PLAN §9. Feature screens are code-split. No /report in v1 (D-12). */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    hydrateFallbackElement: <div aria-busy="true" />,
    children: [
      { index: true, element: <Navigate to="/plan" replace /> },
      {
        path: 'plan',
        lazy: async () => ({ Component: (await import('../features/plan/PlanPage')).PlanPage }),
      },
      {
        path: 'summits',
        lazy: async () => ({
          Component: (await import('../features/summits/SummitsPage')).SummitsPage,
        }),
      },
      {
        path: 'summits/:id',
        lazy: async () => ({
          Component: (await import('../features/summits/SummitDetailPage')).SummitDetailPage,
        }),
      },
      {
        path: 'briefing',
        lazy: async () => ({
          Component: (await import('../features/briefing/BriefingPage')).BriefingPage,
        }),
      },
      {
        path: 'safety',
        lazy: async () => ({
          Component: (await import('../features/safety/SafetyPage')).SafetyPage,
        }),
      },
      {
        path: 'help',
        lazy: async () => ({ Component: (await import('../features/help/HelpPage')).HelpPage }),
      },
      {
        path: 'saved',
        lazy: async () => ({ Component: (await import('../features/saved/SavedPage')).SavedPage }),
      },
      {
        path: 'about',
        lazy: async () => ({ Component: (await import('../features/info/AboutPage')).AboutPage }),
      },
      {
        path: 'data',
        lazy: async () => ({ Component: (await import('../features/info/DataPage')).DataPage }),
      },
      {
        path: 'disclaimer',
        lazy: async () => ({
          Component: (await import('../features/info/DisclaimerPage')).DisclaimerPage,
        }),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
];
