import { createBrowserRouter, Navigate } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { ContentPage } from '../features/content/ContentPage';
import { PreviewPage } from '../features/preview/PreviewPage';
import { PublishPage } from '../features/publish/PublishPage';
import { ScreenBuilderPage } from '../features/screen/ScreenBuilderPage';
import { RequireSession } from './AppShell';

export const routes = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireSession />,
    children: [
      { index: true, element: <Navigate to="/content" replace /> },
      { path: '/content', element: <ContentPage /> },
      { path: '/screen', element: <ScreenBuilderPage /> },
      { path: '/preview', element: <PreviewPage /> },
      { path: '/publish', element: <PublishPage /> },
      { path: '*', element: <Navigate to="/content" replace /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routes);
