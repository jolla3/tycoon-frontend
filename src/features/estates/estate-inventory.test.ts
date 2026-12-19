import { describe, expect, it } from 'vitest';
import type { EstateInventory, EstateInventoryHouse } from '@/lib/api/estates';
import {
  ESTATE_WORKSPACE_CACHE_VERSION,
  estateWorkspaceCacheKey,
  filterInventoryHouses,
  normalizeEstateInventory,
} from './estate-inventory';

const house = (overrides: Partial<EstateInventoryHouse> & { _id: string; houseNumber: string }): EstateInventoryHouse => ({
  status: 'occupied',
  isActive: true,
  houseTypeId: 'type-1',
  houseTypeName: '1BR',
  tenantId: null,
  tenantName: null,
  currentPeriodOutstandingCents: 0,
  ...overrides,
});

const pendoInventory: EstateInventory = {
  totalHouses: 11,
  activeHouses: 11,
  inactiveHouses: 0,
  occupiedHouses: 11,
  vacantHouses: 0,
  unclassifiedHouses: 0,
  houses: Array.from({ length: 11 }, (_, index) =>
    house({
      _id: `house-${index + 1}`,
      houseNumber: index === 10 ? 'special' : `H${String(index + 1).padStart(2, '0')}`,
      tenantName: `Tenant ${index + 1}`,
      currentPeriodOutstandingCents: 100000,
    })
  ),
};

describe('estate workspace inventory', () => {
  it('keeps all 11 active pendo houses visible under the default all filter', () => {
    const inventory = normalizeEstateInventory(pendoInventory);
    expect(inventory.totalHouses).toBe(11);
    expect(inventory.houses).toHaveLength(11);
    expect(filterInventoryHouses(inventory.houses)).toHaveLength(11);
    expect(filterInventoryHouses(inventory.houses, { filter: 'Active' })).toHaveLength(11);
    expect(filterInventoryHouses(inventory.houses, { filter: 'Inactive' })).toHaveLength(0);
    expect(filterInventoryHouses(inventory.houses, { filter: 'Occupied' })).toHaveLength(11);
    expect(filterInventoryHouses(inventory.houses, { filter: 'Vacant' })).toHaveLength(0);
    expect(filterInventoryHouses(inventory.houses, { search: 'special' }).map((h) => h.houseNumber)).toEqual(['special']);
  });

  it('separates inactive and vacant houses with explicit status filters', () => {
    const houses = [
      ...pendoInventory.houses,
      house({ _id: 'inactive-1', houseNumber: 'Z99', status: 'vacant', isActive: false, tenantName: null }),
      house({ _id: 'vacant-1', houseNumber: 'V01', status: 'vacant', isActive: true, tenantName: null }),
    ];
    expect(filterInventoryHouses(houses, { filter: 'All' })).toHaveLength(13);
    expect(filterInventoryHouses(houses, { filter: 'Active' })).toHaveLength(12);
    expect(filterInventoryHouses(houses, { filter: 'Vacant' })).toHaveLength(1);
    expect(filterInventoryHouses(houses, { filter: 'Occupied' })).toHaveLength(11);
    expect(filterInventoryHouses(houses, { filter: 'Inactive' }).map((h) => h.houseNumber)).toEqual(['Z99']);
    expect(filterInventoryHouses(houses, { typeFilter: 'Unclassified' })).toHaveLength(0);
  });

  it('does not present a stale snapshot without inventory as 0 of 0', () => {
    const inventory = normalizeEstateInventory(undefined, {
      activeHouses: 11, inactiveHouses: 1, occupiedHouses: 11, vacantHouses: 0, unclassifiedHouses: 0,
    });
    expect(inventory.houses).toEqual([]);
    expect(inventory.totalHouses).toBe(12);
    expect(inventory.activeHouses).toBe(11);
    expect(inventory.inactiveHouses).toBe(1);
  });

  it('versions the cache key so pre-inventory snapshots are not hydrated', () => {
    expect(ESTATE_WORKSPACE_CACHE_VERSION).toBe('v2');
    expect(estateWorkspaceCacheKey('client:user', 'estate-1')).toBe('client:user:estates:workspace:v2:estate-1');
  });
});
