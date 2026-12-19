'use client';

// src/components/layout/sidebar.tsx
//
// Nav items are filtered by the authenticated user's role AND product
// entitlement (Tycoon V2 capability provider). This is UX only — the
// backend's authorize() + requireProduct() middleware remain the security
// boundary. While capability state is unresolved or errored, product items
// stay hidden. Desktop supports a persisted 260px <-> 72px icon rail; mobile
// uses a temporary drawer that closes on navigation.

import {
  Box,
  Collapse,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  LayoutDashboard,
  Building2,
  Home,
  Users,
  Wallet,
  ArrowLeftRight,
  Landmark,
  MessageSquare,
  FileBarChart,
  UserCog,
  Settings,
  Layers,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useSession } from '@/features/auth/session-context';
import { useCapabilities } from '@/features/capabilities/capability-context';
import { permissions } from '@/lib/permissions/permissions';

const SIDEBAR_WIDTH = 260;
const COLLAPSED_WIDTH = 72;

interface NavLeaf {
  label: string;
  href: string;
  icon: LucideIcon;
}

interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavLeaf[];
}

type NavEntry = NavLeaf | NavGroup;

function isGroup(entry: NavEntry): entry is NavGroup {
  return 'items' in entry;
}

export function Sidebar({
  open,
  onClose,
  onNavigate,
  variant,
  collapsed = false,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate?: () => void;
  variant: 'permanent' | 'temporary';
  collapsed?: boolean;
}) {
  const pathname = usePathname();
  const { user } = useSession();
  const { canUseProduct } = useCapabilities();
  const role = user?.role ?? 'STAFF';
  const hasBanking = canUseProduct('BANKING');
  const hasMpesa = canUseProduct('MPESA');
  const canBanking = permissions.canManageBanking(role) && hasBanking;
  const canMpesaSubmissions = permissions.canManageTenants(role) && hasMpesa;
  const isRail = variant === 'permanent' && collapsed;

  const paymentsItems: NavLeaf[] = [
    { label: 'Overview', href: '/payments', icon: Wallet },
    ...(hasBanking || hasMpesa ? [{ label: 'Transactions', href: '/transactions', icon: ArrowLeftRight } satisfies NavLeaf] : []),
    ...(hasBanking ? [{ label: 'Unmatched', href: '/transactions/unmatched', icon: ArrowLeftRight } satisfies NavLeaf] : []),
    ...(canMpesaSubmissions ? [{ label: 'M-PESA submissions', href: '/payments/mpesa-submissions', icon: MessageSquare } satisfies NavLeaf] : []),
  ];

  const nav: NavEntry[] = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    {
      label: 'Properties',
      icon: Building2,
      items: [
        { label: 'Estates', href: '/estates', icon: Building2 },
        { label: 'House Types', href: '/house-types', icon: Layers },
        { label: 'Houses', href: '/houses', icon: Home },
        { label: 'Tenants', href: '/tenants', icon: Users },
      ],
    },
    {
      label: 'Money In',
      icon: Wallet,
      items: [
        { label: 'All receipts', href: '/payments', icon: Wallet },
        ...paymentsItems.slice(1),
      ],
    },
    ...(canBanking ? [{ label: 'Banking', href: '/banking', icon: Landmark } satisfies NavLeaf] : []),
    { label: 'SMS', href: '/sms', icon: MessageSquare },
    { label: 'Reports', href: '/reports', icon: FileBarChart },
    ...(permissions.canManageStaff(role) ? [{ label: 'Staff', href: '/staff', icon: UserCog } satisfies NavLeaf] : []),
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  const width = isRail ? COLLAPSED_WIDTH : SIDEBAR_WIDTH;

  const content = (
    <Box id={variant === 'temporary' ? 'main-navigation-drawer' : undefined} sx={{ width, overflowX: 'hidden' }}>
      <Toolbar />
      <List sx={{ px: 1 }} aria-label="Main navigation">
        {nav.map((entry) =>
          isGroup(entry) ? (
            <NavGroupItem
              key={entry.label}
              group={entry}
              pathname={pathname}
              collapsed={isRail}
              onNavigate={onNavigate}
            />
          ) : (
            <NavLeafItem key={entry.href} item={entry} pathname={pathname} collapsed={isRail} onNavigate={onNavigate} />
          )
        )}
      </List>
    </Box>
  );

  if (variant === 'permanent') {
    return (
      <Drawer
        variant="permanent"
        sx={{
          width,
          flexShrink: 0,
          [`& .MuiDrawer-paper`]: {
            width,
            overflowX: 'hidden',
            transition: (theme) => theme.transitions.create('width', {
              duration: theme.transitions.duration.shorter,
            }),
          },
        }}
      >
        {content}
      </Drawer>
    );
  }

  return (
    <Drawer
      variant="temporary"
      open={open}
      onClose={onClose}
      ModalProps={{ keepMounted: true }}
      sx={{ [`& .MuiDrawer-paper`]: { width: SIDEBAR_WIDTH } }}
    >
      {content}
    </Drawer>
  );
}

function NavLeafItem({
  item,
  pathname,
  collapsed,
  onNavigate,
}: {
  item: NavLeaf;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  const active = pathname === item.href;
  const button = (
    <ListItemButton
      component={Link}
      href={item.href}
      selected={active}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      sx={{
        borderRadius: 1.5,
        mb: 0.5,
        minHeight: 44,
        ...(collapsed ? { justifyContent: 'center', px: 1.5 } : {}),
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
      }}
    >
      <ListItemIcon sx={{ minWidth: collapsed ? 0 : 36, justifyContent: 'center', color: active ? 'primary.main' : 'text.secondary' }}>
        <Icon size={18} aria-hidden="true" />
      </ListItemIcon>
      {!collapsed ? (
        <ListItemText primary={item.label} primaryTypographyProps={{ fontSize: 14, fontWeight: active ? 600 : 400 }} />
      ) : null}
    </ListItemButton>
  );

  return collapsed ? (
    <Tooltip title={item.label} placement="right" arrow>
      {button}
    </Tooltip>
  ) : (
    button
  );
}

function NavGroupItem({
  group,
  pathname,
  collapsed,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const containsActive = group.items.some((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
  const [expanded, setExpanded] = useState(containsActive);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const Icon = group.icon;

  if (collapsed) {
    const menuId = `nav-group-menu-${group.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    return (
      <>
        <Tooltip title={group.label} placement="right" arrow>
          <ListItemButton
            onClick={(e) => setMenuAnchor(e.currentTarget)}
            selected={containsActive}
            aria-label={group.label}
            aria-haspopup="menu"
            aria-expanded={Boolean(menuAnchor)}
            aria-controls={menuAnchor ? menuId : undefined}
            sx={{
              borderRadius: 1.5,
              mb: 0.5,
              minHeight: 44,
              justifyContent: 'center',
              px: 1.5,
              '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            }}
          >
            <ListItemIcon sx={{ minWidth: 0, justifyContent: 'center', color: containsActive ? 'primary.main' : 'text.secondary' }}>
              <Icon size={18} aria-hidden="true" />
            </ListItemIcon>
          </ListItemButton>
        </Tooltip>
        <Menu
          id={menuId}
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        >
          <Typography variant="overline" sx={{ px: 2, color: 'text.secondary' }} component="div">
            {group.label}
          </Typography>
          {group.items.map((item) => {
            const ItemIcon = item.icon;
            const active = pathname === item.href;
            return (
              <MenuItem
                key={item.href}
                component={Link}
                href={item.href}
                selected={active}
                onClick={() => {
                  setMenuAnchor(null);
                  onNavigate?.();
                }}
                sx={{ minHeight: 44, gap: 1.25 }}
              >
                <ItemIcon size={16} aria-hidden="true" />
                <Typography variant="body2" fontWeight={active ? 600 : 400}>{item.label}</Typography>
              </MenuItem>
            );
          })}
        </Menu>
      </>
    );
  }

  return (
    <>
      <ListItemButton
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        sx={{
          borderRadius: 1.5,
          mb: 0.5,
          minHeight: 44,
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
        }}
      >
        <ListItemIcon sx={{ minWidth: 36, color: containsActive ? 'primary.main' : 'text.secondary' }}>
          <Icon size={18} aria-hidden="true" />
        </ListItemIcon>
        <ListItemText primary={group.label} primaryTypographyProps={{ fontSize: 14, fontWeight: containsActive ? 600 : 400 }} />
      </ListItemButton>
      <Collapse in={expanded} unmountOnExit>
        <Box sx={{ pl: 2 }}>
          {group.items.map((item) => (
            <NavLeafItem key={item.href} item={item} pathname={pathname} collapsed={false} onNavigate={onNavigate} />
          ))}
        </Box>
      </Collapse>
    </>
  );
}

export { SIDEBAR_WIDTH, COLLAPSED_WIDTH };
