import type { EstateInventory, EstateInventoryHouse } from '@/lib/api/estates';

export const HOUSE_FILTERS = ['All', 'Active', 'Occupied', 'Vacant', 'Inactive'] as const;
export type InventoryHouseFilter = (typeof HOUSE_FILTERS)[number];

/** Versioned so cached snapshots written before inventory included all houses are ignored. */
export const ESTATE_WORKSPACE_CACHE_VERSION = 'v2';

export function estateWorkspaceCacheKey(identity: string, estateId: string): string {
  return `${identity}:estates:workspace:${ESTATE_WORKSPACE_CACHE_VERSION}:${estateId}`;
}

interface InventoryFallback {
  activeHouses?: number;
  inactiveHouses?: number;
  occupiedHouses?: number;
  vacantHouses?: number;
  unclassifiedHouses?: number;
}

/**
 * Normalize a workspace inventory payload. When an older/stale snapshot has
 * no inventory object, totals fall back to server-reported occupancy counts
 * rather than displaying a misleading "0 of 0"; houses stay empty until the
 * live workspace payload with the full inventory arrives.
 */
export function normalizeEstateInventory(
  inventory: EstateInventory | null | undefined,
  fallback: InventoryFallback = {}
): EstateInventory {
  if (inventory) {
    const houses = Array.isArray(inventory.houses) ? inventory.houses : [];
    return {
      totalHouses: inventory.totalHouses ?? houses.length,
      activeHouses: inventory.activeHouses ?? houses.filter((h) => h.isActive).length,
      inactiveHouses: inventory.inactiveHouses ?? houses.filter((h) => !h.isActive).length,
      occupiedHouses: inventory.occupiedHouses ?? houses.filter((h) => h.isActive && h.status === 'occupied').length,
      vacantHouses: inventory.vacantHouses ?? houses.filter((h) => h.isActive && h.status !== 'occupied').length,
      unclassifiedHouses: inventory.unclassifiedHouses ?? houses.filter((h) => !h.houseTypeId && !h.houseTypeName).length,
      houses,
    };
  }
  const activeHouses = fallback.activeHouses ?? 0;
  const inactiveHouses = fallback.inactiveHouses ?? 0;
  return {
    totalHouses: activeHouses + inactiveHouses,
    activeHouses,
    inactiveHouses,
    occupiedHouses: fallback.occupiedHouses ?? 0,
    vacantHouses: fallback.vacantHouses ?? 0,
    unclassifiedHouses: fallback.unclassifiedHouses ?? 0,
    houses: [],
  };
}

export function filterInventoryHouses(
  houses: EstateInventoryHouse[],
  options: { filter?: InventoryHouseFilter; typeFilter?: string; search?: string } = {}
): EstateInventoryHouse[] {
  const filter = options.filter ?? 'All';
  const typeFilter = options.typeFilter ?? 'all';
  const term = (options.search ?? '').trim().toLowerCase();
  return houses.filter((h) => {
    if (filter === 'Active' && !h.isActive) return false;
    if (filter === 'Occupied' && !(h.status === 'occupied' && h.isActive)) return false;
    if (filter === 'Vacant' && !(h.status !== 'occupied' && h.isActive)) return false;
    if (filter === 'Inactive' && h.isActive) return false;
    if (typeFilter !== 'all' && (h.houseTypeName || 'Unclassified') !== typeFilter) return false;
    if (term) {
      const haystack = `${h.houseNumber} ${h.tenantName ?? ''} ${h.houseTypeName ?? ''}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}
