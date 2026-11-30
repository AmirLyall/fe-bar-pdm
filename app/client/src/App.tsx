import { createBrowserRouter, RouterProvider, NavLink, Outlet } from 'react-router';
import { useState } from 'react';
import {
  Button,
  Sheet,
  SheetContent,
  useIsMobile,
} from '@databricks/appkit-ui/react';
import { Menu, BarChart3, Package, ListChecks } from 'lucide-react';
import { FleetPage } from './pages/fleet/FleetPage';
import { AssetDetailPage } from './pages/asset/AssetDetailPage';
import { AssetsPage } from './pages/assets/AssetsPage';
import { WorkOrdersPage } from './pages/work-orders/WorkOrdersPage';
import { GeniePanel } from './components/GeniePanel';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
    isActive
      ? 'bg-primary text-primary-foreground'
      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
  }`;

function Layout() {
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(!isMobile);

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Sidebar — persistent on desktop, sheet on mobile */}
      <aside
        className={`hidden md:flex md:w-64 flex-col border-r border-border bg-background`}
      >
        {/* Sidebar Header */}
        <div className="px-4 py-5 border-b border-border">
          <img src="/lowcountry-logo.png" alt="Lowcountry Power & Light" className="h-9 w-auto" />
          <div className="mt-2.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground font-semibold">
            Predictive Maintenance
          </div>
        </div>

        {/* Sidebar Nav */}
        <nav className="flex-1 space-y-1 px-3 py-4">
          <NavLink to="/" end className={navLinkClass}>
            <BarChart3 className="w-4 h-4 flex-none" />
            <span>Fleet Overview</span>
          </NavLink>
          <NavLink to="/assets" className={navLinkClass}>
            <ListChecks className="w-4 h-4 flex-none" />
            <span>Asset Worklist</span>
          </NavLink>
          <NavLink to="/work-orders" className={navLinkClass}>
            <Package className="w-4 h-4 flex-none" />
            <span>Work Orders</span>
          </NavLink>
        </nav>
      </aside>

      {/* Mobile sidebar */}
      {isMobile && (
        <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
          <div className="md:hidden flex items-center px-4 py-3 border-b">
            <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)}>
              <Menu className="h-5 w-5" />
              <span className="sr-only">Open navigation</span>
            </Button>
          </div>
          <SheetContent side="left" className="w-64 p-0">
            <div className="px-4 py-5 border-b border-border">
              <img src="/lowcountry-logo.png" alt="Lowcountry Power & Light" className="h-9 w-auto" />
              <div className="mt-2.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground font-semibold">
                Predictive Maintenance
              </div>
            </div>
            <nav className="space-y-1 px-3 py-4">
              <NavLink to="/" end className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <BarChart3 className="w-4 h-4 flex-none" />
                <span>Fleet Overview</span>
              </NavLink>
              <NavLink to="/assets" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <ListChecks className="w-4 h-4 flex-none" />
                <span>Asset Worklist</span>
              </NavLink>
              <NavLink to="/work-orders" className={navLinkClass} onClick={() => setSidebarOpen(false)}>
                <Package className="w-4 h-4 flex-none" />
                <span>Work Orders</span>
              </NavLink>
            </nav>
          </SheetContent>
        </Sheet>
      )}

      {/* Main content */}
      <main className="flex-1 flex flex-col min-h-screen md:min-h-0">
        {/* Header (top bar on mobile, minimal on desktop) */}
        <header className="md:hidden flex items-center gap-3 px-4 py-3 border-b border-border bg-background">
          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-5 w-5" />
            <span className="sr-only">Open navigation</span>
          </Button>
          <img src="/lowcountry-logo.png" alt="Lowcountry Power & Light" className="h-6 w-auto" />
          <div className="text-xs font-semibold text-muted-foreground">PdM Ops</div>
        </header>

        {/* Page content */}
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
