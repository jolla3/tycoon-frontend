// src/theme/theme.ts
//
// This is the ONE theme for the application (section 4/69 of the frontend
// spec). Do not create a second theme, a second palette, or per-page color
// overrides — extend this file instead.
//
// Tycoon V2 Batch 0 contrast pass (measured WCAG AA):
// - white on #00B4D8 = 2.46:1 and on #0096C7 = 3.39:1 fail for normal text.
//   Filled primary controls use #006494 (white 6.46:1, on #F4F6F8 5.96:1);
//   brand cyan remains a light/decorative accent only.
// - status text colors: success #15803D (4.63:1 on canvas), warning #B45309
//   (4.64:1), error #B91C1C (5.97:1), info #0369A1 (5.48:1).

import { createTheme } from '@mui/material/styles';

export const statusColors = {
  success: '#15803D',
  warning: '#B45309',
  error: '#B91C1C',
  info: '#0369A1',
} as const;

const theme = createTheme({
  palette: {
    mode: 'light', // primary environment is ALWAYS light — see section 5/74
    primary: {
      main: '#006494',
      light: '#00B4D8',
      dark: '#023E8A',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#023E8A',
      light: '#005F92',
      dark: '#03045E',
      contrastText: '#ffffff',
    },
    background: {
      default: '#F4F6F8',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#1A202C',
      secondary: '#4A5568',
    },
    success: { main: statusColors.success, contrastText: '#ffffff' },
    warning: { main: statusColors.warning, contrastText: '#ffffff' },
    error: { main: statusColors.error, contrastText: '#ffffff' },
    info: { main: statusColors.info, contrastText: '#ffffff' },
    divider: '#E2E8F0',
  },
  typography: {
    fontFamily: '"IBM Plex Sans", sans-serif',
    h1: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.2 },
    h2: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.25 },
    h3: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.3 },
    h4: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.3 },
    h5: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.35 },
    h6: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, lineHeight: 1.35 },
    subtitle1: { fontWeight: 600 },
    subtitle2: { fontWeight: 600 },
    button: { fontFamily: '"IBM Plex Sans", sans-serif', fontWeight: 600, letterSpacing: '0.02em', textTransform: 'none' },
  },
  shape: { borderRadius: 8 },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 8,
          padding: '8px 16px',
          fontSize: '0.8125rem',
          letterSpacing: '0.01em',
          whiteSpace: 'nowrap',
        },
        sizeSmall: { padding: '6px 12px' },
        outlined: {
          borderColor: '#CBD5E1',
          '&:hover': { borderColor: '#006494', backgroundColor: 'rgba(0, 100, 148, 0.04)' },
        },
        containedPrimary: {
          background: 'linear-gradient(135deg, #006494 0%, #023E8A 100%)',
          '&:hover': { background: 'linear-gradient(135deg, #00577F 0%, #023E8A 100%)' },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          border: '1px solid #E2E8F0',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03)',
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: { borderRadius: 14, boxShadow: '0 24px 64px rgba(15, 23, 42, 0.18)' },
      },
    },
    MuiDialogTitle: {
      styleOverrides: { root: { fontWeight: 600, fontSize: '1.0625rem' } },
    },
    MuiPopover: {
      styleOverrides: {
        paper: { borderRadius: 10, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.14)' },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 8,
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: '#006494', borderWidth: 2 },
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: { minHeight: 44 },
        indicator: { height: 2, borderRadius: 2 },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          minHeight: 44,
          minWidth: 0,
          padding: '10px 14px',
          fontSize: '0.875rem',
          fontWeight: 600,
          letterSpacing: 0,
          textTransform: 'none',
          '&.Mui-selected': { color: '#006494' },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 999,
          fontFamily: '"IBM Plex Sans", sans-serif',
          fontWeight: 500,
          fontSize: '0.75rem',
        },
        icon: { marginLeft: 6 },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          fontVariantNumeric: 'tabular-nums',
          borderBottom: '1px solid #EEF2F6',
          paddingTop: 10,
          paddingBottom: 10,
        },
        head: {
          fontSize: '0.6875rem',
          fontWeight: 600,
          letterSpacing: '0.045em',
          textTransform: 'uppercase',
          color: '#64748B',
          backgroundColor: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          whiteSpace: 'nowrap',
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          '&.MuiTableRow-hover:hover': { backgroundColor: '#F8FAFC' },
          '&:last-child > td': { borderBottom: 0 },
        },
      },
    },
    MuiAppBar: {
      styleOverrides: { root: { backgroundColor: '#FFFFFF', color: '#1A202C', boxShadow: 'none', borderBottom: '1px solid #E2E8F0' } },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundColor: '#FFFFFF', borderRight: '1px solid #E2E8F0' } },
    },
  },
});

/**
 * Section 7/41 of the redesign mandate: the app must feel layered and
 * bright, not "white card, white card, white card." These are shared CSS
 * background values (NOT MUI theme tokens — sx doesn't support custom
 * palette keys without augmenting the theme type) used directly via `sx`
 * on section/page wrappers. Kept in one place so every page draws from the
 * same restrained set instead of inventing gradients per screen.
 */
export const surfaces = {
  /** Default page canvas — a very subtle cyan-tinted radial wash instead of flat #F4F6F8. */
  pageCanvas:
    'radial-gradient(1200px 480px at 8% -10%, rgba(0,180,216,0.06), transparent 60%), radial-gradient(900px 420px at 110% 0%, rgba(2,62,138,0.05), transparent 55%), #F4F6F8',
  /** Hero / marketing sections — brighter architectural gradient. */
  heroCanvas:
    'linear-gradient(180deg, #FFFFFF 0%, #F0FBFD 40%, #EAF7FA 100%)',
  /** A restrained "data surface" card background used behind charts/KPIs to add depth without going dark. */
  dataSurface: 'linear-gradient(155deg, #FFFFFF 0%, #F7FDFE 100%)',
  /** Thin architectural line motif used as a decorative section divider. */
  lineMotif:
    'repeating-linear-gradient(90deg, rgba(0,180,216,0.08) 0px, rgba(0,180,216,0.08) 1px, transparent 1px, transparent 48px)',
};

export default theme;
