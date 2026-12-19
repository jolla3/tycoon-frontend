'use client';

import { AppBar, Toolbar, Typography, IconButton, Box, Menu, MenuItem, Avatar, Divider } from '@mui/material';
import { Menu as MenuIcon, LogOut, UserRound, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState, type Ref } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { appConfig } from '@/config/app';
import { authApi } from '@/lib/api/auth';
import { useInvalidateSession, useSession } from '@/features/auth/session-context';
import { cacheInvalidateAll } from '@/lib/storage/cache';
import { clearEntireQueue } from '@/lib/sync/sync-queue';
import { clearShellPageCaches } from '@/lib/sync/shell-cache';
import { clearLocalSessionMarker } from '@/lib/session/local-session-marker';
import { useQueryClient } from '@tanstack/react-query';
import { ConnectionStatus } from '@/features/notifications/connection-status';
import { NotificationBell } from '@/features/notifications/notification-bell';

export function Topbar({
  onMenuClick,
  menuButtonRef,
  collapsed = false,
  onToggleCollapse,
}: {
  onMenuClick: () => void;
  menuButtonRef?: Ref<HTMLButtonElement>;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const { user } = useSession();
  const invalidateSession = useInvalidateSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  async function handleLogout() {
    setAnchorEl(null);
    // Section 9 of this pass: logout must be resilient to a failed API
    // call. Whatever happens server-side, we always drop local session
    // state and navigate away — a user must never get stuck "logged in"
    // on-screen just because the logout request itself failed.
    try {
      await authApi.logout();
    } catch {
      // Best-effort — the session cookie may already be gone/expired, or
      // the server is briefly unreachable. Either way we still log the
      // user out locally below.
    } finally {
      // Local state is always wiped on logout — including offline queue items,
      // IndexedDB caches and the shell marker — so a different account can
      // never inherit this user's cached financial data or pending edits.
      invalidateSession();
      queryClient.clear();
      void cacheInvalidateAll();
      void clearEntireQueue();
      await clearShellPageCaches();
      clearLocalSessionMarker();
      router.replace('/login');
    }
  }

  return (
    <AppBar position="fixed" sx={{ zIndex: (t) => t.zIndex.drawer + 1 }}>
      <Toolbar sx={{ gap: 1 }}>
        <IconButton
          ref={menuButtonRef}
          edge="start"
          onClick={onMenuClick}
          sx={{ display: { md: 'none' } }}
          aria-label="Open navigation"
          aria-controls="main-navigation-drawer"
        >
          <MenuIcon size={20} />
        </IconButton>
        {onToggleCollapse ? (
          <IconButton
            edge="start"
            onClick={onToggleCollapse}
            sx={{ display: { xs: 'none', md: 'inline-flex' } }}
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
          </IconButton>
        ) : null}
        <Typography variant="h6" component={Link} href="/dashboard" sx={{ textDecoration: 'none', color: 'inherit', fontSize: 16, mr: 2 }}>
          {appConfig.name}
        </Typography>

        <Box sx={{ flexGrow: 1 }} />

        <ConnectionStatus />
        <NotificationBell />

        <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} aria-label="Profile menu">
          <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.main', fontSize: 14 }}>{user?.name?.charAt(0).toUpperCase() ?? <UserRound size={16} />}</Avatar>
        </IconButton>
        <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
          <Box sx={{ px: 2, py: 1 }}>
            <Typography variant="body2" fontWeight={600}>
              {user?.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {user?.role}
            </Typography>
          </Box>
          <Divider />
          <MenuItem component={Link} href="/profile" onClick={() => setAnchorEl(null)}>
            Profile
          </MenuItem>
          <MenuItem onClick={handleLogout}>
            <LogOut size={16} style={{ marginRight: 8 }} />
            Log out
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
}
