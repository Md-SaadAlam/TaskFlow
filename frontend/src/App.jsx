import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import RouteErrorBoundary from './components/RouteErrorBoundary';
import Loading from './components/Loading';
import { GuestRoute, ProtectedRoute } from './components/RouteGuards';

const Layout = lazy(() => import('./components/Layout'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Workspaces = lazy(() => import('./pages/Workspaces'));
const WorkspaceDetail = lazy(() => import('./pages/WorkspaceDetail'));
const Projects = lazy(() => import('./pages/Projects'));
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'));
const ProjectBoard = lazy(() => import('./pages/ProjectBoard'));
const TaskDetail = lazy(() => import('./pages/TaskDetail'));
const Profile = lazy(() => import('./pages/Profile'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Reports = lazy(() => import('./pages/Reports'));
const Notifications = lazy(() => import('./pages/Notifications'));
const ProjectWizard = lazy(() => import('./pages/ProjectWizard'));
const MyWork = lazy(() => import('./pages/MyWork'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <RouteErrorBoundary>
      <Suspense fallback={<Loading label="Loading page..." />}>
    <Routes>
      {/* Only for logged-out visitors */}
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>

      {/* Only for logged-in users, shown inside the sidebar layout */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/my-work" element={<MyWork />} />
          <Route path="/workspaces" element={<Workspaces />} />
          <Route path="/workspaces/:workspaceId" element={<WorkspaceDetail />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/new" element={<ProjectWizard />} />
          <Route path="/projects/:projectId" element={<ProjectDetail />} />
          <Route path="/projects/:projectId/board" element={<ProjectBoard />} />
          <Route path="/tasks/:taskId" element={<TaskDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/notifications" element={<Notifications />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
      </Suspense>
      </RouteErrorBoundary>
    </>
  );
}
