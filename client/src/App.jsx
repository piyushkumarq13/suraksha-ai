import { Routes, Route, Navigate } from 'react-router-dom';
import { LandingLayout } from './layouts/LandingLayout.jsx';
import { NgoLayout } from './layouts/NgoLayout.jsx';
import { DistrictLayout } from './layouts/DistrictLayout.jsx';
import { RequireRole } from './components/RequireRole.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { ReportPage } from './pages/ReportPage.jsx';
import { TrackPage } from './pages/TrackPage.jsx';
import { TrackByTokenPage } from './pages/TrackByTokenPage.jsx';
import { PublicMapPage } from './pages/PublicMapPage.jsx';
import { SheltersPage } from './pages/SheltersPage.jsx';
import { VerifyPage } from './pages/VerifyPage.jsx';
import { ImpactPage } from './pages/ImpactPage.jsx';
import { CallPage } from './pages/CallPage.jsx';
import { NgosDirectoryPage } from './pages/NgosDirectoryPage.jsx';
import { NgoLoginPage } from './pages/NgoLoginPage.jsx';
import { NgoRegisterPage, NgoRegisterSuccess } from './pages/NgoRegisterPage.jsx';
import { DistrictLoginPage } from './pages/DistrictLoginPage.jsx';
import { CitizenLoginPage } from './pages/CitizenLoginPage.jsx';
import { NgoDashboardPage } from './pages/ngo/NgoDashboardPage.jsx';
import { NgoAlertsPage } from './pages/ngo/NgoAlertsPage.jsx';
import { NgoDispatchesPage } from './pages/ngo/NgoDispatchesPage.jsx';
import { NgoTeamStatusPage } from './pages/ngo/NgoTeamStatusPage.jsx';
import { NgoProfilePage } from './pages/ngo/NgoProfilePage.jsx';
import { DistrictOverviewPage } from './pages/district/DistrictOverviewPage.jsx';
import { DistrictIncidentsPage } from './pages/district/DistrictIncidentsPage.jsx';
import { DistrictNgosPage } from './pages/district/DistrictNgosPage.jsx';
import { DistrictTeamsPage } from './pages/district/DistrictTeamsPage.jsx';
import { DistrictBroadcastsPage } from './pages/district/DistrictBroadcastsPage.jsx';
import { DistrictAuditLogPage } from './pages/district/DistrictAuditLogPage.jsx';
import { DistrictSheltersPage } from './pages/district/DistrictSheltersPage.jsx';

export default function App() {
  return (
    <Routes>
      {/* Citizen-facing routes: fully anonymous, no auth guard. */}
      <Route element={<LandingLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="/track" element={<TrackPage />} />
        <Route path="/track/:token" element={<TrackByTokenPage />} />
        <Route path="/map" element={<PublicMapPage />} />
        <Route path="/shelters" element={<SheltersPage />} />
        <Route path="/verify/:token" element={<VerifyPage />} />
        <Route path="/impact" element={<ImpactPage />} />
        <Route path="/call" element={<CallPage />} />
        <Route path="/ngos" element={<NgosDirectoryPage />} />
        <Route path="/citizen/login" element={<CitizenLoginPage />} />
        <Route path="/ngo/login" element={<NgoLoginPage />} />
        <Route path="/ngo/register" element={<NgoRegisterPage />} />
        <Route path="/ngo/register/success" element={<NgoRegisterSuccess />} />
        <Route path="/district/login" element={<DistrictLoginPage />} />
      </Route>

      {/* NGO shell — protected */}
      <Route
        path="/ngo"
        element={
          <RequireRole role="ngo">
            <NgoLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="/ngo/dashboard" replace />} />
        <Route path="dashboard" element={<NgoDashboardPage />} />
        <Route path="alerts" element={<NgoAlertsPage />} />
        <Route path="dispatches" element={<NgoDispatchesPage />} />
        <Route path="team-status" element={<NgoTeamStatusPage />} />
        <Route path="profile" element={<NgoProfilePage />} />
      </Route>

      {/* District shell — protected */}
      <Route
        path="/district"
        element={
          <RequireRole role="district_official">
            <DistrictLayout />
          </RequireRole>
        }
      >
        <Route index element={<Navigate to="/district/overview" replace />} />
        <Route path="overview" element={<DistrictOverviewPage />} />
        <Route path="incidents" element={<DistrictIncidentsPage />} />
        <Route path="ngos" element={<DistrictNgosPage />} />
<Route path="teams" element={<DistrictTeamsPage />} />
        <Route path="broadcasts" element={<DistrictBroadcastsPage />} />
        <Route path="audit-log" element={<DistrictAuditLogPage />} />
        <Route path="shelters" element={<DistrictSheltersPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
