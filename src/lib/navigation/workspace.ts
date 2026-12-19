/**
 * Workspace navigation — resource IDs live in history state + sessionStorage.
 * They must NEVER appear in the browser path or query string.
 */
export type WorkspaceKind = 'estate' | 'house' | 'tenant' | 'houseType';

const PATH: Record<WorkspaceKind, string> = {
  estate: '/estates/workspace',
  house: '/houses/workspace',
  tenant: '/tenants/workspace',
  houseType: '/house-types/workspace',
};

const KEY: Record<WorkspaceKind, string> = {
  estate: 'estateId',
  house: 'houseId',
  tenant: 'tenantId',
  houseType: 'houseTypeId',
};

/** Optional list-page filter (e.g. payments/reports/sms scoped to an estate). */
const LIST_SCOPE_ESTATE = 'listScopeEstateId';
/** One-shot tenant preset for the Record payment dialog (payments page). */
const LIST_SCOPE_TENANT = 'listScopeTenantId';

export function openWorkspace(
  kind: WorkspaceKind,
  id: string,
  router: { push: (href: string) => void }
) {
  if (typeof window !== 'undefined') {
    sessionStorage.setItem(KEY[kind], id);
    window.history.pushState({ [KEY[kind]]: id }, '', PATH[kind]);
  }
  router.push(PATH[kind]);
}

export function readWorkspaceId(kind: WorkspaceKind): string | null {
  if (typeof window === 'undefined') return null;
  const fromState = (window.history.state as Record<string, string> | null)?.[KEY[kind]];
  if (fromState) return String(fromState);
  return sessionStorage.getItem(KEY[kind]);
}

/** Scope a global list page to an estate without putting the id in the URL. */
export function setListScopeEstate(estateId: string | null) {
  if (typeof window === 'undefined') return;
  if (estateId) sessionStorage.setItem(LIST_SCOPE_ESTATE, estateId);
  else sessionStorage.removeItem(LIST_SCOPE_ESTATE);
}

export function readListScopeEstate(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(LIST_SCOPE_ESTATE);
}

export function readListScopeTenant(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(LIST_SCOPE_TENANT);
}

export function consumeListScopeTenant(): string | null {
  if (typeof window === 'undefined') return null;
  const tenantId = sessionStorage.getItem(LIST_SCOPE_TENANT);
  if (tenantId) sessionStorage.removeItem(LIST_SCOPE_TENANT);
  return tenantId;
}

/** Navigate to a global module while optionally scoping to an estate (no query ids). */
export function openScopedList(
  href: '/payments' | '/reports' | '/sms' | '/houses' | '/tenants',
  estateId: string | null,
  router: { push: (href: string) => void }
) {
  setListScopeEstate(estateId);
  if (href === '/payments') {
    if (typeof window !== 'undefined') sessionStorage.removeItem(LIST_SCOPE_TENANT);
  }
  router.push(href);
}

/**
 * Open Money In and let the operator record a payment for a specific tenant
 * (used by the tenant workspace). Estate and tenant ids stay in sessionStorage,
 * never in the URL; the payments page consumes the tenant preset once.
 */
export function openRecordPayment(
  estateId: string | null,
  tenantId: string | null,
  router: { push: (href: string) => void }
) {
  if (typeof window !== 'undefined') {
    if (estateId) sessionStorage.setItem(LIST_SCOPE_ESTATE, estateId);
    else sessionStorage.removeItem(LIST_SCOPE_ESTATE);
    if (tenantId) sessionStorage.setItem(LIST_SCOPE_TENANT, tenantId);
    else sessionStorage.removeItem(LIST_SCOPE_TENANT);
  }
  router.push('/payments');
}
