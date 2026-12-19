'use client';

import { Alert, Box, Button, Stack, useMediaQuery, useTheme } from '@mui/material';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Topbar } from './topbar';
import { Sidebar } from './sidebar';
import { Footer } from './footer';
import { surfaces } from '@/theme/theme';
import { useSession } from '@/features/auth/session-context';
import { identityKeyFromUser } from '@/lib/session/local-session-marker';
import { WifiOff } from 'lucide-react';

const COLLAPSE_KEY_PREFIX = 'pm.nav.collapsed.v1:';

function readCollapsed(key: string | null): boolean {
  if (!key || typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(key: string | null, value: boolean): void {
  if (!key || typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // localStorage unavailable — collapse still works for this session
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const pathname = usePathname();
  const { user, isOfflineUnverified, offlineShellMarker, refetch } = useSession();
  const isDesktop = useMediaQuery(theme.breakpoints.up('md'));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);
  const collapseKey = user ? `${COLLAPSE_KEY_PREFIX}${identityKeyFromUser(user)}` : null;

  useEffect(() => {
    setCollapsed(readCollapsed(collapseKey));
  }, [collapseKey]);

  // Route-change focus target: the main landmark, without stealing focus on
  // the initial render. Page-level h1 remains the visual/heading anchor.
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  const closeMobileNav = () => {
    setMobileNavOpen(false);
    // Return focus to the menu trigger after the drawer closes.
    requestAnimationFrame(() => menuButtonRef.current?.focus());
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      writeCollapsed(collapseKey, next);
      return next;
    });
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <Box
        component="a"
        href="#main"
        sx={{
          position: 'fixed',
          left: 16,
          top: -80,
          zIndex: (t) => t.zIndex.tooltip + 1,
          bgcolor: 'background.paper',
          color: 'primary.main',
          px: 2,
          py: 1.5,
          borderRadius: 1.5,
          border: '1px solid',
          borderColor: 'primary.main',
          textDecoration: 'none',
          fontWeight: 600,
          '&:focus': { top: 12 },
        }}
      >
        Skip to main content
      </Box>
      <Topbar
        onMenuClick={() => setMobileNavOpen(true)}
        menuButtonRef={menuButtonRef}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapsed}
      />
      <Sidebar
        variant={isDesktop ? 'permanent' : 'temporary'}
        open={mobileNavOpen}
        onClose={closeMobileNav}
        onNavigate={closeMobileNav}
        collapsed={collapsed}
      />
      <Box
        component="main"
        id="main"
        ref={mainRef}
        tabIndex={-1}
        sx={{
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          minWidth: 0,
          background: surfaces.pageCanvas,
          outline: 'none',
        }}
      >
        <Box sx={{ height: 64 }} /> {/* Toolbar offset */}
        {isOfflineUnverified ? (
          <Alert
            severity="warning"
            icon={<WifiOff size={18} />}
            sx={{ mx: { xs: 2, md: 3 }, mt: 2, alignItems: 'center' }}
            action={
              <Stack direction="row" spacing={1}>
                <Button color="inherit" size="small" onClick={refetch}>Retry</Button>
                <Button color="inherit" size="small" href="/login">Sign in</Button>
              </Stack>
            }
          >
            Offline — showing cached pages from the last verified sign-in
            {offlineShellMarker ? ` (${offlineShellMarker.email})` : ''}. Authentication will be re-checked when the server is reachable; cached data may be stale.
          </Alert>
        ) : null}
        <Box sx={{ flexGrow: 1, p: { xs: 2, md: 3 } }}>{children}</Box>
        <Footer />
      </Box>
    </Box>
  );
}
