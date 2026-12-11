import { useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { useAuth0 } from '@auth0/auth0-react';

// Context
import { ApiAuthProvider } from './contexts/ApiAuthContext';
import { UserProvider } from './contexts/UserContext';

// Layouts
import Layout from './components/Layout';
import PublicLayout from './components/public/PublicLayout';

// Public Pages
import Home from './pages/Home';
import Work from './pages/Work';
import WorkDetail from './pages/WorkDetail';
import About from './pages/About';
import Contact from './pages/Contact';
import InvoicePaid from './pages/InvoicePaid';

// Admin Pages (Protected)
import DashboardEntry from './components/DashboardEntry';
import Profile from './pages/Profile';
import Leads from './pages/Leads';
import Clients from './pages/Clients';
import Users from './pages/Users';
import Projects from './pages/Projects';
import ProjectHub from './pages/ProjectHub';
import TaskTypes from './pages/TaskTypes';
import TimeEntries from './pages/TimeEntries';
import Reports from './pages/Reports';
import Insights from './pages/Insights';
import SavedReports from './pages/SavedReports';
import Payroll from './pages/Payroll';
import Expenses from './pages/Expenses';
import Backups from './pages/Backups';
import Invoices from './pages/Invoices';
import Proposals from './pages/Proposals';
import PortfolioAdmin from './pages/PortfolioAdmin';
import PortfolioPitches from './pages/PortfolioPitches';
import PitchPortfolio from './pages/PitchPortfolio';
import SiteConfig from './pages/SiteConfig';
import IntakeConfig from './pages/IntakeConfig';
import PortalHome from './pages/portal/PortalHome';
import PortalProjects from './pages/portal/PortalProjects';
import PortalProjectDetail from './pages/portal/PortalProjectDetail';
import PortalSettings from './pages/portal/PortalSettings';
import MemberHub from './pages/member/MemberHub';
import MemberProjects from './pages/member/MemberProjects';
import MemberEntries from './pages/member/MemberEntries';
import MemberProfile from './pages/member/MemberProfile';
import MemberSchedule from './pages/member/MemberSchedule';
import TimeBlocks from './pages/TimeBlocks';
import InternalWorkspace from './pages/InternalWorkspace';

// Components
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import ClientRoute from './components/ClientRoute';
import MemberOrAdminRoute from './components/MemberOrAdminRoute';
import PortalLayout from './components/portal/PortalLayout';
import MemberLayout from './components/member/MemberLayout';
import Loading from './components/Loading';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function App() {
  const { isLoading } = useAuth0();

  if (isLoading) {
    return <Loading />;
  }

  return (
    <>
    <ScrollToTop />
    <ApiAuthProvider>
    <UserProvider>
    <Routes>
      {/* ============================================
          PUBLIC ROUTES — PublicLayout (brand site)
          ============================================ */}
      <Route
        path="/"
        element={
          <PublicLayout>
            <Home />
          </PublicLayout>
        }
      />
      <Route
        path="/work"
        element={
          <PublicLayout>
            <Work />
          </PublicLayout>
        }
      />
      <Route
        path="/work/:slug"
        element={
          <PublicLayout>
            <WorkDetail />
          </PublicLayout>
        }
      />
      <Route
        path="/for/:slug"
        element={
          <PublicLayout>
            <PitchPortfolio />
          </PublicLayout>
        }
      />
      <Route
        path="/about"
        element={
          <PublicLayout>
            <About />
          </PublicLayout>
        }
      />
      <Route
        path="/contact"
        element={
          <PublicLayout>
            <Contact />
          </PublicLayout>
        }
      />
      <Route
        path="/invoices/paid"
        element={
          <PublicLayout>
            <InvoicePaid />
          </PublicLayout>
        }
      />

      {/* ============================================
          PORTAL ROUTES — client role
          ============================================ */}
      <Route
        path="/portal"
        element={
          <ProtectedRoute>
            <ClientRoute>
              <PortalLayout />
            </ClientRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<PortalHome />} />
        <Route path="projects" element={<PortalProjects />} />
        <Route path="projects/:id" element={<PortalProjectDetail />} />
        <Route path="settings" element={<PortalSettings />} />
      </Route>

      {/* ============================================
          MEMBER ROUTES — member + admin dogfooding
          ============================================ */}
      <Route
        path="/member"
        element={
          <ProtectedRoute>
            <MemberOrAdminRoute>
              <MemberLayout />
            </MemberOrAdminRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<MemberHub />} />
        <Route path="projects" element={<MemberProjects />} />
        <Route path="projects/:id" element={<ProjectHub />} />
        <Route path="entries" element={<MemberEntries />} />
        <Route path="schedule" element={<MemberSchedule />} />
        <Route path="profile" element={<MemberProfile />} />
      </Route>

      {/* ============================================
          ADMIN ROUTES — Admin Layout (protected)
          ============================================ */}
      <Route
        path="/dashboard"
        element={
          <Layout>
            <ProtectedRoute>
              <MemberOrAdminRoute>
                <DashboardEntry />
              </MemberOrAdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/profile"
        element={
          <Layout>
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/leads"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Leads />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/clients"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Clients />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/internal-workspace"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <InternalWorkspace />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/time-blocks"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <TimeBlocks />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/projects"
        element={
          <Layout>
            <ProtectedRoute>
              <Projects />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/projects/:id"
        element={
          <Layout>
            <ProtectedRoute>
              <MemberOrAdminRoute>
                <ProjectHub />
              </MemberOrAdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/task-types"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <TaskTypes />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/entries"
        element={
          <Layout>
            <ProtectedRoute>
              <TimeEntries />
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/reports/saved"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <SavedReports />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/reports/insights"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Insights />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/reports"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Reports />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/backups"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Backups />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/expenses"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Expenses />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/payroll"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Payroll />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/invoices"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Invoices />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/proposals"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Proposals />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/portfolio-pitches"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <PortfolioPitches />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/portfolio-admin"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <PortfolioAdmin />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/intake-config"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <IntakeConfig />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/site-config"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <SiteConfig />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
      <Route
        path="/users"
        element={
          <Layout>
            <ProtectedRoute>
              <AdminRoute>
                <Users />
              </AdminRoute>
            </ProtectedRoute>
          </Layout>
        }
      />
    </Routes>
    </UserProvider>
    </ApiAuthProvider>
    </>
  );
}

export default App;
