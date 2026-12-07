import {
  CashAccount,
  DEFAULT_AED_RATE_PKR,
  DEFAULT_CD_PERCENT,
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  InventoryItem,
  PendingSyncOperation,
  Shop,
  ShopDataset,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_MOBILE,
  ThemeMode,
  UserAccount,
} from '../types/abms';
import { addDaysIsoDate, computeRmbCosting, generateId, todayIsoDate } from './crypto';

const DB_NAME = 'abms_aqsa_offline_v1';
const DB_VERSION = 1;
const STORE_DATASETS = 'shop_datasets';
const STORE_ACCOUNTS = 'accounts';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORE_META = 'meta';

const LS_SESSION_KEY = 'abms_active_session_v1';
const LS_ACCOUNTS_KEY = 'abms_accounts_backup_v1';
const LS_QUEUE_KEY = 'abms_sync_queue_backup_v1';
const LS_SHOP_PREFIX = 'abms_shop_backup_v1_';

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 1500);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(STORE_DATASETS)) {
          database.createObjectStore(STORE_DATASETS);
        }
        if (!database.objectStoreNames.contains(STORE_ACCOUNTS)) {
          database.createObjectStore(STORE_ACCOUNTS);
        }
        if (!database.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
          database.createObjectStore(STORE_SYNC_QUEUE);
        }
        if (!database.objectStoreNames.contains(STORE_META)) {
          database.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function idbGet<T>(store: string, key: string): Promise<T | null> {
  const database = await openIdb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(store: string, key: string, value: T): Promise<void> {
  const database = await openIdb();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = database.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAccountsRegistry(): Promise<UserAccount[]> {
  const filterDemo = (list: UserAccount[]) => list.filter((u) => u.uid !== 'test_admin_demo' && u.email !== 'admin@abms.local');
  const idbVal = await idbGet<UserAccount[]>(STORE_ACCOUNTS, 'all');
  if (idbVal && Array.isArray(idbVal)) return filterDemo(idbVal);
  try {
    const raw = localStorage.getItem(LS_ACCOUNTS_KEY);
    if (raw) return filterDemo(JSON.parse(raw) as UserAccount[]);
  } catch {
    // ignore
  }
  return [];
}

export async function saveAccountsRegistry(accounts: UserAccount[]): Promise<void> {
  try {
    localStorage.setItem(LS_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota error
  }
  await idbSet(STORE_ACCOUNTS, 'all', accounts);
}

export function createDefaultCashAccounts(shopId: string): CashAccount[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: `cash_${shopId}_mzn_1`.slice(0, 64),
      shopId,
      group: 'mzn_bank',
      name: 'Meezan Bank (AHMER IQBAL)',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `cash_${shopId}_bank_1`.slice(0, 64),
      shopId,
      group: 'bank_1',
      name: 'Bank 1',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `cash_${shopId}_bank_2`.slice(0, 64),
      shopId,
      group: 'bank_2',
      name: 'Bank 2',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `cash_${shopId}_bank_3`.slice(0, 64),
      shopId,
      group: 'bank_3',
      name: 'Bank 3',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `cash_${shopId}_cash_1`.slice(0, 64),
      shopId,
      group: 'cash_1',
      name: 'Cash 1 (Cash Hath Me 1)',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: `cash_${shopId}_cash_2`.slice(0, 64),
      shopId,
      group: 'cash_2',
      name: 'Cash 2 (Cash Hath Me 2)',
      balancePkr: 0,
      transactions: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function normalizeShopDataset(ds: ShopDataset): ShopDataset {
  const rawCash = Array.isArray(ds.cashAccounts) ? ds.cashAccounts : [];
  return {
    ...ds,
    shop: {
      ...ds.shop,
      rmbRatePkr: ds.shop.rmbRatePkr ?? ds.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
      aedRatePkr: ds.shop.aedRatePkr ?? DEFAULT_AED_RATE_PKR,
      screenPermissions: ds.shop.screenPermissions ?? {},
    },
    inventory: Array.isArray(ds.inventory) ? ds.inventory : [],
    customers: Array.isArray(ds.customers) ? ds.customers : [],
    suppliers: Array.isArray(ds.suppliers) ? ds.suppliers : [],
    invoices: Array.isArray(ds.invoices) ? ds.invoices : [],
    creditNotes: Array.isArray(ds.creditNotes) ? ds.creditNotes : [],
    purchases: Array.isArray(ds.purchases) ? ds.purchases : [],
    purchaseOrders: Array.isArray(ds.purchaseOrders) ? ds.purchaseOrders : [],
    stockLosses: Array.isArray(ds.stockLosses) ? ds.stockLosses : [],
    paymentProofs: Array.isArray(ds.paymentProofs) ? ds.paymentProofs : [],
    shipments: Array.isArray(ds.shipments) ? ds.shipments : [],
    khataEntries: Array.isArray(ds.khataEntries) ? ds.khataEntries : [],
    paymentReminders: Array.isArray(ds.paymentReminders) ? ds.paymentReminders : [],
    employeeCodes: Array.isArray(ds.employeeCodes) ? ds.employeeCodes : [],
    cashAccounts: rawCash.length > 0 ? rawCash : createDefaultCashAccounts(ds.shop.shopId),
    notRefundedExpenses: Array.isArray(ds.notRefundedExpenses) ? ds.notRefundedExpenses : [],
  };
}

export async function loadShopDataset(shopId: string): Promise<ShopDataset | null> {
  const idbVal = await idbGet<ShopDataset>(STORE_DATASETS, shopId);
  if (idbVal) return normalizeShopDataset(idbVal);
  try {
    const raw = localStorage.getItem(`${LS_SHOP_PREFIX}${shopId}`);
    if (raw) return normalizeShopDataset(JSON.parse(raw) as ShopDataset);
  } catch {
    // ignore
  }
  return null;
}

export async function saveShopDataset(dataset: ShopDataset): Promise<void> {
  const normalized = normalizeShopDataset(dataset);
  try {
    localStorage.setItem(`${LS_SHOP_PREFIX}${normalized.shop.shopId}`, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  await idbSet(STORE_DATASETS, normalized.shop.shopId, normalized);
}

export async function loadAllLocalShops(): Promise<ShopDataset[]> {
  const database = await openIdb();
  if (database) {
    const datasets = await new Promise<ShopDataset[]>((resolve) => {
      try {
        const tx = database.transaction(STORE_DATASETS, 'readonly');
        const req = tx.objectStore(STORE_DATASETS).getAll();
        req.onsuccess = () => resolve(((req.result as ShopDataset[]) || []).map(normalizeShopDataset));
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
    if (datasets.length > 0) return datasets;
  }
  const fallback: ShopDataset[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k && k.startsWith(LS_SHOP_PREFIX)) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) fallback.push(normalizeShopDataset(JSON.parse(raw) as ShopDataset));
      } catch {
        // ignore
      }
    }
  }
  return fallback;
}

export function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem('abms_theme_mode_v1');
    if (raw === 'day') return 'day';
  } catch {
    // ignore
  }
  return 'night';
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem('abms_theme_mode_v1', mode);
  } catch {
    // ignore
  }
}

export async function loadSyncQueue(): Promise<PendingSyncOperation[]> {
  const idbVal = await idbGet<PendingSyncOperation[]>(STORE_SYNC_QUEUE, 'queue');
  if (idbVal && Array.isArray(idbVal)) return idbVal;
  try {
    const raw = localStorage.getItem(LS_QUEUE_KEY);
    if (raw) return JSON.parse(raw) as PendingSyncOperation[];
  } catch {
    // ignore
  }
  return [];
}

export async function saveSyncQueue(queue: PendingSyncOperation[]): Promise<void> {
  try {
    localStorage.setItem(LS_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
  await idbSet(STORE_SYNC_QUEUE, 'queue', queue);
}

export function saveActiveSessionMeta(meta: { uid: string; shopId: string; rememberMe: boolean } | null): void {
  try {
    localStorage.removeItem(LS_SESSION_KEY);
    sessionStorage.removeItem(LS_SESSION_KEY);
    if (!meta) return;
    if (meta.rememberMe) {
      localStorage.setItem(LS_SESSION_KEY, JSON.stringify(meta));
    } else {
      sessionStorage.setItem(LS_SESSION_KEY, JSON.stringify(meta));
    }
  } catch {
    // ignore
  }
}

export function loadActiveSessionMeta(): { uid: string; shopId: string; rememberMe: boolean } | null {
  try {
    const ss = sessionStorage.getItem(LS_SESSION_KEY);
    if (ss) return JSON.parse(ss);
    const ls = localStorage.getItem(LS_SESSION_KEY);
    if (ls) return JSON.parse(ls);
  } catch {
    // ignore
  }
  return null;
}

export async function saveLastActivityTimestamp(uid: string, timestampMs: number): Promise<void> {
  try {
    localStorage.setItem(`abms_last_active_${uid}`, String(timestampMs));
  } catch {
    // ignore
  }
  await idbSet(STORE_META, `last_active_${uid}`, timestampMs);
}

export async function loadLastActivityTimestamp(uid: string): Promise<number> {
  const idbVal = await idbGet<number>(STORE_META, `last_active_${uid}`);
  if (typeof idbVal === 'number') return idbVal;
  try {
    const raw = localStorage.getItem(`abms_last_active_${uid}`);
    if (raw) return Number(raw) || 0;
  } catch {
    // ignore
  }
  return 0;
}

export function createStarterShopDataset(shop: Shop): ShopDataset {
  const today = todayIsoDate();
  const nowIso = new Date().toISOString();
  const normalizedShop: Shop = {
    ...shop,
    currentRatePkr: shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
    defaultCdPercent: shop.defaultCdPercent ?? DEFAULT_CD_PERCENT,
  };

  const c1Calc = computeRmbCosting({
    itemAmountRmb: 91.24,
    itemWeightKg: 0.869,
    batchFridgeRmb: 11.12,
    batchTotalWeightKg: 37,
    purchaseRatePkr: DEFAULT_PURCHASE_RATE_PKR,
    profitPercent: DEFAULT_PROFIT_PERCENT,
    gPercent: DEFAULT_G_PERCENT,
    currentRatePkr: normalizedShop.currentRatePkr,
  });

  const inv1: InventoryItem = {
    id: generateId('sku'),
    shopId: normalizedShop.shopId,
    skuId: 'NA-EMR-801',
    skuName: 'Emerald Oval 6x8mm',
    size: '6x8mm',
    category: 'Emerald',
    subCategory: 'Natural Oval',
    color: 'Deep Green',
    shape: 'Oval',
    oneTp: 1.85,
    itemUnit: 'G',
    batchNo: 'B-101',
    cent: 185,
    fridge: 'F-01',
    openingWeight: 42.5,
    openingPieces: 24,
    currentStockWeight: 42.5,
    currentStockPieces: 24,
    costPrice: Number((c1Calc.purchaseCostPkr / 42.5).toFixed(2)),
    salePrice: Number((c1Calc.salePricePkr / 42.5).toFixed(2)),
    recPurDate: today,
    remarks: 'Opening Lot Swat',
    itemAmountRmb: 91.24,
    itemWeightKg: 0.869,
    batchFridgeRmb: 11.12,
    batchTotalWeightKg: 37,
    fridgePerKgRmb: c1Calc.fridgePerKgRmb,
    fridgeForItemRmb: c1Calc.fridgeForItemRmb,
    totalCostRmb: c1Calc.totalCostRmb,
    purchaseRatePkr: DEFAULT_PURCHASE_RATE_PKR,
    purchaseRateLocked: true,
    profitPercent: DEFAULT_PROFIT_PERCENT,
    gPercent: DEFAULT_G_PERCENT,
    purchaseCostPkr: c1Calc.purchaseCostPkr,
    purchaseTotalPkr: c1Calc.purchaseTotalPkr,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const c2Calc = computeRmbCosting({
    itemAmountRmb: 128.5,
    itemWeightKg: 1.15,
    batchFridgeRmb: 11.12,
    batchTotalWeightKg: 37,
    purchaseRatePkr: DEFAULT_PURCHASE_RATE_PKR,
    profitPercent: DEFAULT_PROFIT_PERCENT,
    gPercent: DEFAULT_G_PERCENT,
    currentRatePkr: normalizedShop.currentRatePkr,
  });

  const inv2: InventoryItem = {
    id: generateId('sku'),
    shopId: normalizedShop.shopId,
    skuId: 'NA-RUB-402',
    skuName: 'Burmese Ruby Cut 5x7mm',
    size: '5x7mm',
    category: 'Ruby',
    subCategory: 'Faceted',
    color: 'Pigeon Blood Red',
    shape: 'Pear',
    oneTp: 1.4,
    itemUnit: 'Pcs',
    batchNo: 'B-102',
    cent: 140,
    fridge: 'F-02',
    openingWeight: 21.0,
    openingPieces: 15,
    currentStockWeight: 21.0,
    currentStockPieces: 15,
    costPrice: Number((c2Calc.purchaseCostPkr / 15).toFixed(2)),
    salePrice: Number((c2Calc.salePricePkr / 15).toFixed(2)),
    recPurDate: today,
    remarks: 'Certified Parcel',
    itemAmountRmb: 128.5,
    itemWeightKg: 1.15,
    batchFridgeRmb: 11.12,
    batchTotalWeightKg: 37,
    fridgePerKgRmb: c2Calc.fridgePerKgRmb,
    fridgeForItemRmb: c2Calc.fridgeForItemRmb,
    totalCostRmb: c2Calc.totalCostRmb,
    purchaseRatePkr: DEFAULT_PURCHASE_RATE_PKR,
    purchaseRateLocked: true,
    profitPercent: DEFAULT_PROFIT_PERCENT,
    gPercent: DEFAULT_G_PERCENT,
    purchaseCostPkr: c2Calc.purchaseCostPkr,
    purchaseTotalPkr: c2Calc.purchaseTotalPkr,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const c1 = {
    id: generateId('cust'),
    shopId: shop.shopId,
    name: 'Al-Madina Jewellers',
    mobile: '+923002145678',
    ptcl: '022-2781234',
    address: 'Sarafa Bazar, Shop #14',
    city: 'BHP',
    allowAccess: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const s1 = {
    id: generateId('sup'),
    shopId: shop.shopId,
    name: 'Swat Emerald Traders',
    mobile: '+923459123456',
    address: 'Namak Mandi Gemstone Market, Peshawar',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  return {
    shop,
    inventory: [inv1, inv2],
    customers: [c1],
    suppliers: [s1],
    invoices: [],
    creditNotes: [],
    purchases: [],
    purchaseOrders: [],
    stockLosses: [],
    paymentProofs: [],
    shipments: [],
    khataEntries: [],
    paymentReminders: [],
    employeeCodes: [],
    cashAccounts: createDefaultCashAccounts(shop.shopId),
    notRefundedExpenses: [],
  };
}

export async function ensureSuperAdminSeeded(): Promise<{ account: UserAccount; dataset: ShopDataset }> {
  const accounts = await loadAccountsRegistry();
  const existing = accounts.find(
    (a) => a.email.toLowerCase() === SUPER_ADMIN_EMAIL || a.mobile === SUPER_ADMIN_MOBILE
  );
  const shopId = existing?.shopId || 'shop_na_gems_owner';
  const nowIso = new Date().toISOString();
  const today = todayIsoDate();

  let account: UserAccount;
  if (existing) {
    account = {
      ...existing,
      role: 'super_admin',
      email: SUPER_ADMIN_EMAIL,
      mobile: SUPER_ADMIN_MOBILE,
      passwordHash: '',
    };
    if (
      existing.role !== 'super_admin' ||
      existing.email !== SUPER_ADMIN_EMAIL ||
      existing.mobile !== SUPER_ADMIN_MOBILE ||
      existing.passwordHash !== ''
    ) {
      const idx = accounts.findIndex((a) => a.uid === existing.uid);
      if (idx >= 0) {
        accounts[idx] = account;
        await saveAccountsRegistry(accounts);
      }
    }
  } else {
    account = {
      uid: 'owner_ahmer_iqbal',
      fullName: 'Ahmer Iqbal',
      mobile: SUPER_ADMIN_MOBILE,
      email: SUPER_ADMIN_EMAIL,
      shopId,
      role: 'super_admin',
      passwordHash: '',
      biometricEnabled: false,
      lockTimerSeconds: 300,
      pinHash: '',
      screenCaptureBlocked: false,
      rememberMe: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    accounts.push(account);
    await saveAccountsRegistry(accounts);
  }

  let dataset = await loadShopDataset(shopId);
  if (!dataset) {
    const shop: Shop = {
      shopId,
      shopName: 'Nazim Ahmer Nagina (N.A GEMS)',
      ownerUid: account.uid,
      ownerName: 'Ahmer Iqbal',
      ownerEmail: SUPER_ADMIN_EMAIL,
      ownerMobile: SUPER_ADMIN_MOBILE,
      plan: 'lifetime_pro',
      subscriptionStatus: 'active',
      trialStartDate: today,
      subscriptionStartDate: today,
      subscriptionEndDate: addDaysIsoDate(today, 36500),
      currentRatePkr: DEFAULT_CURRENT_RATE_PKR,
      defaultCdPercent: DEFAULT_CD_PERCENT,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    dataset = createStarterShopDataset(shop);
    await saveShopDataset(dataset);
  }
  return { account, dataset };
}
