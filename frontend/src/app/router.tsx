import { lazy, Suspense } from 'react'
import { createBrowserRouter, Navigate } from 'react-router'

import { AgentDetailPage } from '@/features/agents/AgentDetailPage'
import { AgentListPage } from '@/features/agents/AgentListPage'
import { BenchmarkPage } from '@/features/benchmarks/BenchmarkPage'
import { SuiteEditorPage } from '@/features/benchmarks/SuiteEditorPage'
import { SuiteListPage } from '@/features/benchmarks/SuiteListPage'
import { SuiteRunPage } from '@/features/benchmarks/SuiteRunPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { EvaluationsPage } from '@/features/evaluations/EvaluationsPage'
import { BenchmarkReportPage, ReportsPage } from '@/features/reports/ReportsPage'
import { FailuresPage } from '@/features/failures/FailuresPage'
import { RegressionsPage } from '@/features/regressions/RegressionsPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RunDetailPage } from '@/features/runs/RunDetailPage'
import { RunLauncherPage } from '@/features/runs/RunLauncherPage'
import { RunListPage } from '@/features/runs/RunListPage'
import { ScenarioDetailPage } from '@/features/scenarios/ScenarioDetailPage'
import { ScenarioListPage } from '@/features/scenarios/ScenarioListPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { StatusPage } from '@/features/status/StatusPage'

import { ErrorPage } from './ErrorPage'
import { RequireAuth, RequireOwner } from './auth/guards'
import { AgentEditorRoute, EditorRoute } from './EditorRoute'
import { AppShell } from './layout/AppShell'
import { NotFoundPage } from './NotFoundPage'

// Shared parts with sample data, for checking them by eye. Left out of production builds.
const ComponentsPage = import.meta.env.DEV
  ? lazy(() => import('@/features/dev/ComponentsPage').then((m) => ({ default: m.ComponentsPage })))
  : null

const Crash = import.meta.env.DEV ? lazy(() => import('@/features/dev/Crash').then((m) => ({ default: m.Crash }))) : null

export const routes = [
  { path: '/login', element: <LoginPage />, errorElement: <ErrorPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    // Reached only if the shell itself crashes; a page that crashes is caught below, inside the shell.
    errorElement: <ErrorPage />,
    children: [{ errorElement: <ErrorPage />, children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'reports/:id', element: <BenchmarkReportPage /> },
      { path: 'scenarios', element: <ScenarioListPage /> },
      { path: 'scenarios/new', element: <EditorRoute mode="create" /> },
      { path: 'scenarios/:id', element: <ScenarioDetailPage /> },
      { path: 'scenarios/:id/edit', element: <EditorRoute mode="edit" /> },
      { path: 'agents', element: <AgentListPage /> },
      { path: 'agents/new', element: <AgentEditorRoute mode="create" /> },
      { path: 'agents/:id', element: <AgentDetailPage /> },
      { path: 'agents/:id/edit', element: <AgentEditorRoute mode="edit" /> },
      { path: 'runs', element: <RunListPage /> },
      { path: 'runs/new', element: <RunLauncherPage /> },
      { path: 'runs/:id', element: <RunDetailPage /> },
      { path: 'failures', element: <FailuresPage /> },
      { path: 'evaluations', element: <EvaluationsPage /> },
      { path: 'suites', element: <SuiteListPage /> },
      { path: 'suites/:id', element: <BenchmarkPage /> },
      { path: 'suites/new', element: <RequireOwner><SuiteEditorPage mode="create" /></RequireOwner> },
      { path: 'suites/:id/edit', element: <RequireOwner><SuiteEditorPage mode="edit" /></RequireOwner> },
      { path: 'suite-runs/:id', element: <SuiteRunPage /> },
      { path: 'compare', element: <RegressionsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'status', element: <StatusPage /> },
      ...(ComponentsPage && Crash ? [{ path: 'dev/components', element: <Suspense><ComponentsPage /></Suspense> }, { path: 'dev/crash', element: <Suspense><Crash /></Suspense> }] : []),
      { path: '*', element: <NotFoundPage /> },
    ] }],
  },
]

export const router = createBrowserRouter(routes)
