/**
 * App shell: sidebar navigation (a sheet on mobile), routed pages, and the floating Genie panel.
 *
 * Pages
 *   /                Fleet Overview   KPIs, station status, status legend
 *   /assets          Asset Worklist   every asset, filterable, highest risk first
 *   /asset/:assetId  Asset Detail     scores, ML predictions, live telemetry, AI recommendation
 *   /work-orders     Work Orders      request workflow + historical CMMS log
 */
import { createBrowserRouter, RouterProvider, NavLink, Outlet } from 'react-router';
import { useState } from 'react';
import { Button, Sheet, SheetContent, useIsMobile } from '@databricks/appkit-ui/react';
import { Menu, BarChart3, Package, ListChecks } from 'lucide-react';
import { FleetPage } from './pages/fleet/FleetPage';
import { AssetDetailPage } from './pages/asset/AssetDetailPage';
import { AssetsPage } from './pages/assets/AssetsPage';
import { WorkOrdersPage } from './pages/work-orders/WorkOrdersPage';
import { GeniePanel } from './components/GeniePanel';

const NAV_ITEMS = [
  { to: '/', label: 'Fleet Overview', icon: BarChart3, end: true },
  { to: '/assets', label: 'Asset Worklist', icon: ListChecks, end: false },
  { to: '/work-orders', label: 'Work Orders', icon: Package, end: false },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
    isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
  }`;

function Brand() {
  return (
    <div className="px-4 py-5 border-b border-border">
      <img src="/lowcountry-logo.svg" alt="Lowcountry Power & Light" className="h-9 w-auto" />
      <div className="mt-2.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground font-semibold">
        Predictive Maintenance
      </div>
    </div>
  );
}

/** Nav links, shared by the desktop sidebar and the mobile sheet. `onNavigate` closes the sheet. */
function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="flex-1 space-y-1 px-3 py-4">
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={navLinkClass} onClick={onNavigate}>
          <Icon className="w-4 h-4 flex-none" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function Layout() {
  const isMobile = useIsMobile();
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Desktop: persistent sidebar */}
      <aside className="hidden md:flex md:w-64 flex-col border-r border-border bg-background">
        <Brand />
        <NavLinks />
      </aside>

      {/* Mobile: slide-out sheet, opened from the header menu button */}
      {isMobile && (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent side="left" className="w-64 p-0">
            <Brand />
            <NavLinks onNavigate={() => setSheetOpen(false)} />
          </SheetContent>
        </Sheet>
      )}

      <main className="flex-1 flex flex-col min-h-screen md:min-h-0">
        <header className="md:hidden flex items-center gap-3 px-4 py-3 border-b border-border bg-background">
          <Button variant="ghost" size="icon" onClick={() => setSheetOpen(true)}>
            <Menu className="h-5 w-5" />
            <span className="sr-only">Open navigation</span>
          </Button>
          <img src="/lowcountry-logo.svg" alt="Lowcountry Power & Light" className="h-6 w-auto" />
        </header>

        <div className="flex-1 overflow-auto px-4 md:px-6 py-6 max-w-7xl mx-auto w-full">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <FleetPage /> },
      { path: '/assets', element: <AssetsPage /> },
      { path: '/asset/:assetId', element: <AssetDetailPage /> },
      { path: '/work-orders', element: <WorkOrdersPage /> },
    ],
  },
]);

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <GeniePanel />
    </>
  );
}
