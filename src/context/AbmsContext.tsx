import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { applyAuthPersistence, auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CashAccount,
  CashAccountGroup,
  CashAccountTransaction,
  CreditNote,
  Customer,
  DEFAULT_AED_RATE_PKR,
  DEFAULT_CD_PERCENT,
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  EmployeeAccessCode,
  InventoryItem,
  Invoice,
  KhataEntry,
  NotRefundedExpense,
  PaymentMethod,
  PaymentProof,
  PaymentReminder,
  PendingSyncOperation,
  Purchase,
  PurchaseOrder,
  PurchaseOrderLineItem,
  PurchaseOrderStatus,
  ScreenPermissionMap,
  SensitiveScreenKey,
  Shipment,
  ShipmentPartyItem,
  ShipmentPayment,
  ShipmentStatus,
  Shop,
  ShopDataset,
  StockLoss,
  SUBSCRIPTION_PLANS,
  SubscriptionPlan,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_MOBILE,
  Supplier,
  ThemeMode,
  UserAccount,
} from '../types/abms';
import {
  addDaysIsoDate,
  computeRmbCosting,
  generateFourDigitOtp,
  generateId,
  isStrictProOwnerIdentity,
  isSuperAdminIdentity,
  normalizePakistanMobile,
  sha256Hash,
  todayIsoDate,
} from '../utils/crypto';
import {
  createStarterShopDataset,
  ensureSuperAdminSeeded,
  loadAccountsRegistry,
  loadActiveSessionMeta,
  loadAllLocalShops,
  loadLastActivityTimestamp,
  loadShopDataset,
  loadSyncQueue,
  loadThemeMode,
  normalizeShopDataset,
  saveAccountsRegistry,
  saveActiveSessionMeta,
  saveLastActivityTimestamp,
  saveShopDataset,
  saveSyncQueue,
  saveThemeMode,
} from '../utils/localDb';

export interface SubscriptionAccessInfo {
  isSuperAdmin: boolean;
  isPro: boolean;
  isExpired: boolean;
  showExpiryWarning: boolean;
  daysLeft: number;
  statusLabel: string;
}

interface SignupPayload {
  fullName: string;
  mobile: string;
  email: string;
  password: string;
  shopName: string;
  rememberMe: boolean;
}

interface AbmsContextValue {
  booting: boolean;
  currentUser: UserAccount | null;
  activeShopDataset: ShopDataset | null;
  viewingShopId: string;
  subscriptionAccess: SubscriptionAccessInfo;
  isOnline: boolean;
  isCloudConnected: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  isAppLocked: boolean;
  expiryWarningDismissed: boolean;
  dismissExpiryWarning: () => void;
  themeMode: ThemeMode;
  toggleThemeMode: (next?: ThemeMode) => void;

  // Admin overview datasets
  allUsers: UserAccount[];
  allShops: Shop[];
  allPaymentProofs: PaymentProof[];

  pendingGoogleOwner: UserAccount | null;

  // Auth actions
  loginWithEmail: (
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  loginWithMobilePassword: (
    mobile: string,
    password: string,
    rememberMe: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  loginWithEmployeeCode: (code: string, rememberMe: boolean) => Promise<{ ok: boolean; error?: string }>;
  requestMobileOtp: (mobile: string) => Promise<{ ok: boolean; otp?: string; error?: string }>;
  loginWithMobileOtp: (mobile: string, otp: string, rememberMe: boolean) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: (rememberMe: boolean) => Promise<{ ok: boolean; error?: string; needsProPassword?: boolean }>;
  completeGoogleProUnlock: (password: string, rememberMe: boolean) => Promise<{ ok: boolean; error?: string }>;
  cancelPendingGoogleOwner: () => Promise<void>;
  signupAccount: (data: SignupPayload) => Promise<{ ok: boolean; error?: string }>;
  sendEmailForgotPassword: (email: string) => Promise<{ ok: boolean; message: string }>;
  resetPasswordWithMobileOtp: (
    mobile: string,
    otp: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
  logout: () => Promise<void>;
  connectCloudSync: () => Promise<{ ok: boolean; error?: string }>;

  // Biometric & Lock Actions
  unlockAppSuccess: () => void;
  lockAppNow: () => void;
  updateSecuritySettings: (patch: {
    biometricEnabled?: boolean;
    biometricCredentialId?: string;
    lockTimerSeconds?: number;
    newPin?: string;
    screenCaptureBlocked?: boolean;
  }) => Promise<void>;
  verifyUserPin: (pin: string) => Promise<boolean>;

  // Business Data Actions
  updateShopRates: (patch: {
    currentRatePkr?: number;
    defaultCdPercent?: number;
    rmbRatePkr?: number;
    aedRatePkr?: number;
  }) => Promise<void>;
  saveInventoryItem: (item: Omit<InventoryItem, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<void>;
  deleteInventoryItems: (ids: string[]) => Promise<void>;
  saveCustomer: (cust: Omit<Customer, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<Customer>;
  toggleCustomerAccess: (customerId: string) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  saveSupplier: (sup: Omit<Supplier, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<Supplier>;
  deleteSupplier: (id: string) => Promise<void>;
  saveInvoice: (inv: Omit<Invoice, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<Invoice>;
  dispatchAndLockInvoice: (invoiceId: string) => Promise<Invoice | null>;
  markInvoiceReminderDone: (invoiceId: string) => Promise<void>;
  deletePendingInvoice: (invoiceId: string) => Promise<{ ok: boolean; error?: string }>;
  createAdminCreditNote: (payload: {
    invoiceId: string;
    reason: string;
    items: CreditNote['items'];
  }) => Promise<{ ok: boolean; error?: string; note?: CreditNote }>;
  savePurchase: (
    purchase: Omit<Purchase, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string },
    newSkuSpecs?: Record<
      string,
      {
        size: string;
        category: string;
        subCategory: string;
        color: string;
        shape: string;
        oneTp: number;
        cent: number;
      }
    >
  ) => Promise<Purchase>;
  deletePurchase: (purchaseId: string) => Promise<void>;
  savePurchaseOrder: (
    po: Omit<PurchaseOrder, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<PurchaseOrder>;
  updatePurchaseOrderStatus: (
    poId: string,
    patch: { status: PurchaseOrderStatus; followUpDate?: string; followUpNote?: string }
  ) => Promise<void>;
  receivePurchaseOrderItems: (
    poId: string,
    receivedMap: Record<string, number>
  ) => Promise<{ updatedSkus: number; createdSkus: number }>;
  deletePurchaseOrder: (poId: string) => Promise<void>;
  recordStockLoss: (loss: { skuId: string; quantity: number; reason: string; date: string }) => Promise<void>;

  // Shipments Actions
  saveShipment: (
    shipment: Omit<Shipment, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Shipment>;
  deleteShipment: (shipmentId: string) => Promise<void>;
  updateShipmentStatus: (shipmentId: string, status: ShipmentStatus) => Promise<void>;
  addShipmentPartyItem: (shipmentId: string, item: Omit<ShipmentPartyItem, 'id'>) => Promise<void>;
  addShipmentPayment: (shipmentId: string, payment: Omit<ShipmentPayment, 'id'>) => Promise<void>;

  // Customer Khata Actions
  saveKhataEntry: (
    entry: Omit<KhataEntry, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<KhataEntry>;
  deleteKhataEntry: (entryId: string) => Promise<void>;

  // Dashboard Payment Reminders
  savePaymentReminder: (
    reminder: Omit<PaymentReminder, 'id' | 'shopId' | 'createdAt' | 'updatedAt' | 'done'> & { id?: string; done?: boolean }
  ) => Promise<PaymentReminder>;
  markPaymentReminderDone: (reminderId: string) => Promise<void>;
  deletePaymentReminder: (reminderId: string) => Promise<void>;

  // Employee Access Code Actions
  saveEmployeeCode: (
    code: Omit<EmployeeAccessCode, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<EmployeeAccessCode>;
  toggleEmployeeCode: (id: string) => Promise<void>;
  deleteEmployeeCode: (id: string) => Promise<void>;

  // Amount In Hand (MZN Banks, Banks 1-3, Dasti Persons, Cash 1-2)
  saveCashAccount: (payload: { id?: string; group: CashAccountGroup; name: string; initialBalancePkr?: number }) => Promise<CashAccount>;
  adjustCashAccountBalance: (
    accountId: string,
    payload: { type: 'add' | 'remove'; amountPkr: number; date: string; note: string }
  ) => Promise<void>;
  deleteCashAccount: (accountId: string) => Promise<void>;

  // Not Refunded Expense Actions
  saveExpenseEntry: (
    entry: Omit<NotRefundedExpense, 'id' | 'shopId' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<NotRefundedExpense>;
  markExpenseRefunded: (expenseId: string, refundedDate?: string) => Promise<void>;
  deleteExpenseEntry: (expenseId: string) => Promise<void>;

  // Per-User Admin Allow Controls (Sensitive Screens)
  hasScreenAccess: (screen: SensitiveScreenKey) => boolean;
  setUserScreenPermission: (targetUserKey: string, screen: SensitiveScreenKey, allowed: boolean) => Promise<void>;
  getScreenAccessUsersList: () => Array<{ key: string; label: string; subtitle: string; permissions: ScreenPermissionMap }>;

  // Subscription & Admin Actions
  submitSubscriptionPaymentProof: (payload: {
    plan: 'monthly' | 'yearly';
    method: PaymentMethod;
    transactionId: string;
    screenshotDataUrl?: string;
  }) => Promise<PaymentProof>;
  adminReviewPaymentProof: (proof: PaymentProof, decision: 'approved' | 'rejected') => Promise<void>;
  adminUpdateShopSubscription: (payload: {
    shopId: string;
    plan: SubscriptionPlan;
    extendDays?: number;
    setFreeLifetime?: boolean;
  }) => Promise<void>;
  adminResetUserPassword: (uid: string, newPassword: string) => Promise<void>;
  switchViewingShop: (shopId: string) => Promise<void>;
  syncNow: () => Promise<{ synced: number; remaining: number }>;
}

const AbmsContext = createContext<AbmsContextValue | null>(null);

function stripClientOnlyFields(obj: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined) return;
    if (k === 'rememberMe' || k === 'resetOtpCode' || k === 'biometricCredentialId') return;
    copy[k] = v;
  });
  return copy;
}

function sanitizeForFirestore(obj: Record<string, unknown>, isNew = false): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  Object.entries(stripClientOnlyFields(obj)).forEach(([k, v]) => {
    if (k === 'createdAt') {
      copy[k] = isNew ? serverTimestamp() : Timestamp.fromDate(new Date(String(v) || Date.now()));
    } else if (k === 'updatedAt') {
      copy[k] = serverTimestamp();
    } else {
      copy[k] = v;
    }
  });
  if (isNew && !copy.createdAt) copy.createdAt = serverTimestamp();
  if (!copy.updatedAt && 'updatedAt' in obj) copy.updatedAt = serverTimestamp();
  return copy;
}

function getOpSortOrder(col: PendingSyncOperation['collection']): number {
  if (col === 'shop') return 0;
  if (col === 'user') return 1;
  if (col === 'invoices') return 2;
  if (col === 'creditNotes') return 4;
  return 3;
}

function convertSnapshotDoc<T extends Record<string, unknown>>(docId: string, raw: Record<string, unknown>): T {
  const createdAt =
    raw.createdAt instanceof Timestamp
      ? raw.createdAt.toDate().toISOString()
      : String(raw.createdAt || new Date().toISOString());
  const updatedAt =
    raw.updatedAt instanceof Timestamp
      ? raw.updatedAt.toDate().toISOString()
      : String(raw.updatedAt || createdAt);
  return { ...raw, id: docId, createdAt, updatedAt } as unknown as T;
}

function getCollectionPath(shopId: string, col: PendingSyncOperation['collection'], docId: string): string {
  if (col === 'shop') return `shops/${shopId}`;
  if (col === 'user') return `users/${docId}`;
  return `shops/${shopId}/${col}/${docId}`;
}

export const AbmsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booting, setBooting] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [activeShopDataset, setActiveShopDataset] = useState<ShopDataset | null>(null);
  const [viewingShopId, setViewingShopId] = useState<string>('');
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncQueue, setSyncQueue] = useState<PendingSyncOperation[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [expiryWarningDismissed, setExpiryWarningDismissed] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [proAuthToken, setProAuthToken] = useState<string | null>(null);
  const [pendingGoogleOwner, setPendingGoogleOwner] = useState<UserAccount | null>(null);

  useEffect(() => {
    saveThemeMode(themeMode);
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      if (themeMode === 'night') {
        root.classList.add('dark');
        root.setAttribute('data-theme', 'night');
      } else {
        root.classList.remove('dark');
        root.setAttribute('data-theme', 'day');
      }
    }
  }, [themeMode]);

  const toggleThemeMode = useCallback((next?: ThemeMode) => {
    setThemeMode((prev) => next ?? (prev === 'night' ? 'day' : 'night'));
  }, []);

  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [allShops, setAllShops] = useState<Shop[]>([]);
  const [allPaymentProofs, setAllPaymentProofs] = useState<PaymentProof[]>([]);

  const queueRef = useRef<PendingSyncOperation[]>([]);
  queueRef.current = syncQueue;

  const syncingRef = useRef(false);

  const currentUserRef = useRef<UserAccount | null>(null);
  currentUserRef.current = currentUser;

  const datasetRef = useRef<ShopDataset | null>(null);
  datasetRef.current = activeShopDataset;

  const enqueueSync = useCallback(
    async (op: Omit<PendingSyncOperation, 'id' | 'createdAt' | 'retries'>) => {
      const entry: PendingSyncOperation = {
        ...op,
        id: generateId('sync'),
        createdAt: new Date().toISOString(),
        retries: 0,
      };
      const next = [...queueRef.current.filter((q) => !(q.collection === op.collection && q.docId === op.docId && q.shopId === op.shopId)), entry];
      setSyncQueue(next);
      await saveSyncQueue(next);
      return next;
    },
    []
  );

  const flushSyncQueue = useCallback(async (overrideQueue?: PendingSyncOperation[]): Promise<{ synced: number; remaining: number }> => {
    const queue = overrideQueue ?? queueRef.current;
    const fbUser = auth.currentUser;
    if (!navigator.onLine || queue.length === 0 || !fbUser) {
      return { synced: 0, remaining: queue.length };
    }
    if (syncingRef.current) {
      return { synced: 0, remaining: queue.length };
    }
    syncingRef.current = true;
    setIsSyncing(true);

    const isFbAdmin =
      Boolean(fbUser.emailVerified) && (fbUser.email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;

    const ordered = [...queue].sort((a, b) => getOpSortOrder(a.collection) - getOpSortOrder(b.collection));
    let synced = 0;
    const remaining: PendingSyncOperation[] = [];

    for (const op of ordered) {
      const path = getCollectionPath(op.shopId, op.collection, op.docId);
      const docRef = doc(db, path);
      try {
        const existingSnap = await getDoc(docRef);

        if (op.action === 'delete') {
          if (!existingSnap.exists()) {
            synced += 1;
            continue;
          }
          if (op.collection === 'invoices') {
            const ex = existingSnap.data();
            if (ex.locked === true || ex.status === 'DISPATCHED') {
              synced += 1;
              continue;
            }
          }
          await deleteDoc(docRef);
          synced += 1;
          continue;
        }

        if (!op.payload) {
          synced += 1;
          continue;
        }

        if (!existingSnap.exists()) {
          // CREATE
          const createPayload = sanitizeForFirestore(op.payload, true);
          if (op.collection === 'creditNotes' || op.collection === 'stockLosses') {
            delete createPayload.updatedAt;
          }
          if (op.collection === 'shop' && !isFbAdmin) {
            createPayload.ownerUid = fbUser.uid;
            createPayload.plan = 'trial';
            createPayload.subscriptionStatus = 'trial';
          }
          if (op.collection === 'user' && !isFbAdmin) {
            createPayload.uid = fbUser.uid;
            createPayload.role = 'shop_owner';
          }
          await setDoc(docRef, createPayload);
          synced += 1;
          continue;
        }

        // UPDATE (strictly preserve existing createdAt Timestamp and immutable rule fields)
        const existingData = existingSnap.data() as Record<string, unknown>;

        if (op.collection === 'creditNotes' || op.collection === 'stockLosses') {
          synced += 1;
          continue;
        }
        if (op.collection === 'invoices' && (existingData.locked === true || existingData.status === 'DISPATCHED')) {
          synced += 1;
          continue;
        }
        if (op.collection === 'paymentProofs' && !isFbAdmin) {
          synced += 1;
          continue;
        }

        const updatePayload: Record<string, unknown> = {
          ...stripClientOnlyFields(op.payload),
          createdAt: existingData.createdAt,
          updatedAt: serverTimestamp(),
        };

        if (op.collection === 'shop') {
          updatePayload.shopId = existingData.shopId;
          updatePayload.ownerUid = existingData.ownerUid;
          if (!isFbAdmin) {
            updatePayload.ownerEmail = existingData.ownerEmail;
            updatePayload.plan = existingData.plan;
            updatePayload.subscriptionStatus = existingData.subscriptionStatus;
            updatePayload.trialStartDate = existingData.trialStartDate;
            updatePayload.subscriptionStartDate = existingData.subscriptionStartDate;
            updatePayload.subscriptionEndDate = existingData.subscriptionEndDate;
          }
        } else if (op.collection === 'user') {
          updatePayload.uid = existingData.uid;
          if (!isFbAdmin) {
            updatePayload.role = existingData.role;
            updatePayload.shopId = existingData.shopId;
            updatePayload.email = existingData.email;
          }
        } else if (op.collection === 'inventory') {
          if (existingData.purchaseRateLocked === true && 'purchaseRatePkr' in existingData) {
            updatePayload.purchaseRatePkr = existingData.purchaseRatePkr;
          }
        } else if (op.collection === 'invoices') {
          updatePayload.invoiceNo = existingData.invoiceNo;
        }

        await setDoc(docRef, updatePayload);
        synced += 1;
      } catch (err) {
        remaining.push({
          ...op,
          retries: op.retries + 1,
          lastError: err instanceof Error ? err.message : String(err),
        });
      }
    }

    setSyncQueue(remaining);
    await saveSyncQueue(remaining);
    if (synced > 0) {
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }
    syncingRef.current = false;
    setIsSyncing(false);
    return { synced, remaining: remaining.length };
  }, []);

  // Load initial offline session and seeded super admin metadata
  useEffect(() => {
    let active = true;
    const init = async () => {
      await ensureSuperAdminSeeded();
      const loadedQueue = await loadSyncQueue();
      const accounts = await loadAccountsRegistry();
      const localShops = await loadAllLocalShops();
      if (!active) return;

      setSyncQueue(loadedQueue);
      setAllUsers(accounts);
      setAllShops(localShops.map((d) => d.shop));
      setAllPaymentProofs(localShops.flatMap((d) => d.paymentProofs));

      const sess = loadActiveSessionMeta();
      if (sess) {
        const user = accounts.find((a) => a.uid === sess.uid);
        if (user && isSuperAdminIdentity(user.email, user.mobile)) {
          // Pro Owner session must always authenticate fresh into memory-only Bearer token
          saveActiveSessionMeta(null);
        } else if (user) {
          let dataset = await loadShopDataset(user.shopId);
          if (!dataset) {
            const today = todayIsoDate();
            dataset = createStarterShopDataset({
              shopId: user.shopId,
              shopName: `${user.fullName} Gems & Jewellery`,
              ownerUid: user.uid,
              ownerName: user.fullName,
              ownerEmail: user.email,
              ownerMobile: user.mobile,
              plan: 'trial',
              subscriptionStatus: 'trial',
              trialStartDate: today,
              subscriptionStartDate: today,
              subscriptionEndDate: addDaysIsoDate(today, 7),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
            await saveShopDataset(dataset);
          }
          if (!active) return;
          setProAuthToken(null);
          setCurrentUser({ ...user, role: user.role === 'staff' ? 'staff' : 'shop_owner' });
          setActiveShopDataset(dataset);
          setViewingShopId(dataset.shop.shopId);
          if (user.biometricEnabled) {
            setIsAppLocked(true);
          }
        }
      }
      setBooting(false);
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  // Network listeners for Offline -> Auto-Sync
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushSyncQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushSyncQueue]);

  // Firebase Auth listener + reactive state for real-time listeners
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser && navigator.onLine) {
        void flushSyncQueue();
      }
    });
    return unsubAuth;
  }, [flushSyncQueue]);

  // Periodic background queue flush + focus/visibility sync
  useEffect(() => {
    if (!isOnline || !firebaseUser) return;
    const interval = setInterval(() => {
      if (queueRef.current.length > 0) {
        void flushSyncQueue();
      }
    }, 30 * 1000);
    const onFocus = () => {
      if (queueRef.current.length > 0) {
        void flushSyncQueue();
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible' && queueRef.current.length > 0) {
        void flushSyncQueue();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isOnline, firebaseUser, flushSyncQueue]);

  // Attach live Firestore snapshot listeners for active shop when Firebase Auth user is active
  useEffect(() => {
    if (!currentUser || !viewingShopId || !firebaseUser || !isOnline) return;

    const shopId = viewingShopId;
    const isFbAdmin =
      Boolean(firebaseUser.emailVerified) && (firebaseUser.email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL;

    const collectionsToSync: Array<keyof Pick<
      ShopDataset,
      | 'inventory'
      | 'customers'
      | 'suppliers'
      | 'invoices'
      | 'creditNotes'
      | 'purchases'
      | 'purchaseOrders'
      | 'stockLosses'
      | 'paymentProofs'
      | 'shipments'
      | 'khataEntries'
      | 'paymentReminders'
      | 'employeeCodes'
      | 'cashAccounts'
      | 'notRefundedExpenses'
    >> = [
      'inventory',
      'customers',
      'suppliers',
      'invoices',
      'creditNotes',
      'purchases',
      'purchaseOrders',
      'stockLosses',
      'paymentProofs',
      'shipments',
      'khataEntries',
      'paymentReminders',
      'employeeCodes',
      'cashAccounts',
      'notRefundedExpenses',
    ];

    const unsubscribers: Array<() => void> = [];

    // Live listener on active Shop document (syncs C.D rates, plan changes, shop info across all devices)
    const shopDocRef = doc(db, 'shops', shopId);
    const unsubShop = onSnapshot(
      shopDocRef,
      (snap) => {
        if (!snap.exists()) {
          if (datasetRef.current?.shop && !snap.metadata.fromCache) {
            const localShop = datasetRef.current.shop;
            const shopForCloud: Shop = {
              ...localShop,
              ownerUid: isFbAdmin ? localShop.ownerUid : firebaseUser.uid,
              plan: isFbAdmin ? localShop.plan : 'trial',
              subscriptionStatus: isFbAdmin ? localShop.subscriptionStatus : 'trial',
            };
            const payload = sanitizeForFirestore(shopForCloud as unknown as Record<string, unknown>, true);
            void setDoc(shopDocRef, payload).catch(() => {});
          }
          return;
        }
        const raw = snap.data() as Record<string, unknown>;
        const createdAt =
          raw.createdAt instanceof Timestamp ? raw.createdAt.toDate().toISOString() : String(raw.createdAt || new Date().toISOString());
        const updatedAt =
          raw.updatedAt instanceof Timestamp ? raw.updatedAt.toDate().toISOString() : String(raw.updatedAt || createdAt);
        const remoteShop = { ...raw, shopId: snap.id, createdAt, updatedAt } as unknown as Shop;
        setActiveShopDataset((prev) => {
          if (!prev || prev.shop.shopId !== shopId) return prev;
          const updated: ShopDataset = { ...prev, shop: { ...prev.shop, ...remoteShop } };
          void saveShopDataset(updated);
          return updated;
        });
        setAllShops((prev) => {
          const exists = prev.some((s) => s.shopId === remoteShop.shopId);
          return exists ? prev.map((s) => (s.shopId === remoteShop.shopId ? { ...s, ...remoteShop } : s)) : [...prev, remoteShop];
        });
      },
      (error) => {
        if (error.message.includes('Missing or insufficient permissions')) {
          try {
            handleFirestoreError(error, OperationType.GET, `shops/${shopId}`);
          } catch {
            // Keep local offline dataset running seamlessly
          }
        }
      }
    );
    unsubscribers.push(unsubShop);

    for (const colName of collectionsToSync) {
      const path = `shops/${shopId}/${colName}`;
      const unsub = onSnapshot(
        query(collection(db, path), limit(500)),
        (snapshot) => {
          // Ignore empty cache snapshots before server sync confirms
          if (snapshot.empty && snapshot.metadata.fromCache) return;

          const remoteItems = snapshot.docs.map((d) =>
            convertSnapshotDoc<Record<string, unknown>>(d.id, d.data() as Record<string, unknown>)
          );

          // Overlay unsynced pending local operations for this shop+collection so offline edits aren't overwritten before flushing
          const pendingForCol = queueRef.current.filter((q) => q.shopId === shopId && q.collection === colName);
          const pendingDeletes = new Set(pendingForCol.filter((q) => q.action === 'delete').map((q) => q.docId));
          const pendingSets = new Map<string, Record<string, unknown>>();
          pendingForCol
            .filter((q) => q.action === 'set' && q.payload)
            .forEach((q) => pendingSets.set(q.docId, q.payload!));

          const mergedMap = new Map<string, Record<string, unknown>>();
          remoteItems.forEach((item) => {
            const id = String(item.id);
            if (!pendingDeletes.has(id)) {
              mergedMap.set(id, item);
            }
          });
          pendingSets.forEach((payload, id) => {
            mergedMap.set(id, { ...mergedMap.get(id), ...payload, id });
          });

          const mergedList = Array.from(mergedMap.values());
          setActiveShopDataset((prev) => {
            if (!prev || prev.shop.shopId !== shopId) return prev;
            const next = { ...prev, [colName]: mergedList } as unknown as ShopDataset;
            void saveShopDataset(next);
            return next;
          });
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        },
        (error) => {
          if (error.message.includes('Missing or insufficient permissions')) {
            try {
              handleFirestoreError(error, OperationType.LIST, path);
            } catch {
              // Keep local offline dataset running seamlessly
            }
          }
        }
      );
      unsubscribers.push(unsub);
    }

    // Super Admin live real-time listeners across all registered users & shops
    if (isFbAdmin) {
      const unsubUsers = onSnapshot(
        query(collection(db, 'users'), limit(200)),
        (snap) => {
          if (snap.empty && snap.metadata.fromCache) return;
          const remoteUsers = snap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const createdAt =
              raw.createdAt instanceof Timestamp ? raw.createdAt.toDate().toISOString() : String(raw.createdAt || new Date().toISOString());
            const updatedAt =
              raw.updatedAt instanceof Timestamp ? raw.updatedAt.toDate().toISOString() : String(raw.updatedAt || createdAt);
            return { ...raw, uid: d.id, createdAt, updatedAt } as unknown as UserAccount;
          });
          setAllUsers((prev) => {
            const map = new Map<string, UserAccount>();
            prev.forEach((u) => map.set(u.uid, u));
            remoteUsers.forEach((u) => map.set(u.uid, { ...map.get(u.uid), ...u }));
            const nextList = Array.from(map.values());
            void saveAccountsRegistry(nextList);
            return nextList;
          });
        },
        () => {}
      );
      const unsubAllShops = onSnapshot(
        query(collection(db, 'shops'), limit(200)),
        (snap) => {
          if (snap.empty && snap.metadata.fromCache) return;
          const remoteShops = snap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            const createdAt =
              raw.createdAt instanceof Timestamp ? raw.createdAt.toDate().toISOString() : String(raw.createdAt || new Date().toISOString());
            const updatedAt =
              raw.updatedAt instanceof Timestamp ? raw.updatedAt.toDate().toISOString() : String(raw.updatedAt || createdAt);
            return { ...raw, shopId: d.id, createdAt, updatedAt } as unknown as Shop;
          });
          setAllShops((prev) => {
            const map = new Map<string, Shop>();
            prev.forEach((s) => map.set(s.shopId, s));
            remoteShops.forEach((s) => map.set(s.shopId, { ...map.get(s.shopId), ...s }));
            return Array.from(map.values());
          });
        },
        () => {}
      );
      unsubscribers.push(unsubUsers, unsubAllShops);
    }

    return () => {
      unsubscribers.forEach((u) => u());
    };
  }, [currentUser, viewingShopId, isOnline, firebaseUser]);

  // Biometric & User-Controlled Auto-Lock Timer (enforced even for Super Admin!)
  useEffect(() => {
    if (!currentUser || !currentUser.biometricEnabled) return;

    const touchActivity = () => {
      void saveLastActivityTimestamp(currentUser.uid, Date.now());
    };

    const checkTimerExpiry = async () => {
      if (isAppLocked) return;
      if (currentUser.lockTimerSeconds === -1) return; // Never auto-lock while open
      const last = await loadLastActivityTimestamp(currentUser.uid);
      if (!last) {
        touchActivity();
        return;
      }
      const elapsedSec = (Date.now() - last) / 1000;
      if (elapsedSec >= currentUser.lockTimerSeconds) {
        setIsAppLocked(true);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        touchActivity();
      } else {
        void checkTimerExpiry();
      }
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, touchActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    const interval = setInterval(() => void checkTimerExpiry(), 5000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, touchActivity));
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [currentUser, isAppLocked]);

  // Privacy Shield screenshot/blur protection CSS class on document.body
  useEffect(() => {
    const blocked = Boolean(currentUser?.screenCaptureBlocked);
    if (blocked) {
      document.body.classList.add('abms-privacy-shield');
    } else {
      document.body.classList.remove('abms-privacy-shield', 'abms-window-blurred');
    }
    const onBlur = () => {
      if (blocked) document.body.classList.add('abms-window-blurred');
    };
    const onFocus = () => {
      document.body.classList.remove('abms-window-blurred');
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [currentUser?.screenCaptureBlocked]);

  const refreshAdminOverview = useCallback(async () => {
    const accounts = await loadAccountsRegistry();
    const localShops = await loadAllLocalShops();
    let shopsList = localShops.map((d) => d.shop);
    let usersList = accounts;
    let proofsList = localShops.flatMap((d) => d.paymentProofs);

    if (navigator.onLine && auth.currentUser && isSuperAdminIdentity(auth.currentUser.email, null)) {
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        if (!usersSnap.empty) {
          const remoteUsers = usersSnap.docs.map((d) => d.data() as UserAccount);
          const mergedMap = new Map<string, UserAccount>();
          accounts.forEach((u) => mergedMap.set(u.uid, u));
          remoteUsers.forEach((u) => mergedMap.set(u.uid, { ...mergedMap.get(u.uid), ...u }));
          usersList = Array.from(mergedMap.values());
          await saveAccountsRegistry(usersList);
        }
        const shopsSnap = await getDocs(collection(db, 'shops'));
        if (!shopsSnap.empty) {
          const remoteShops = shopsSnap.docs.map((d) => d.data() as Shop);
          const sMap = new Map<string, Shop>();
          shopsList.forEach((s) => sMap.set(s.shopId, s));
          remoteShops.forEach((s) => sMap.set(s.shopId, { ...sMap.get(s.shopId), ...s }));
          shopsList = Array.from(sMap.values());

          const remoteProofs: PaymentProof[] = [];
          for (const s of shopsList) {
            try {
              const pSnap = await getDocs(collection(db, `shops/${s.shopId}/paymentProofs`));
              pSnap.docs.forEach((pd) => remoteProofs.push(pd.data() as PaymentProof));
            } catch {
              // ignore individual shop proof read failure
            }
          }
          if (remoteProofs.length > 0) {
            const pMap = new Map<string, PaymentProof>();
            proofsList.forEach((p) => pMap.set(p.id, p));
            remoteProofs.forEach((p) => pMap.set(p.id, p));
            proofsList = Array.from(pMap.values());
          }
        }
      } catch {
        // Offline / fallback to local registry
      }
    }

    setAllUsers(usersList);
    setAllShops(shopsList);
    setAllPaymentProofs(proofsList);
  }, []);

  const verifyProOwnerOnServer = async (payload: {
    channel: 'email' | 'mobile' | 'both';
    email?: string;
    mobile?: string;
    password: string;
  }): Promise<{ ok: true; token: string } | { ok: false; error: string }> => {
    try {
      const response = await fetch('/api/auth/pro-unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { ok?: boolean; token?: string; error?: string };
      if (!response.ok || !data.ok || typeof data.token !== 'string') {
        return { ok: false, error: data.error || 'Invalid credentials for Pro owner account.' };
      }
      return { ok: true, token: data.token };
    } catch {
      return { ok: false, error: 'Unable to reach verification server. Please check connection and retry.' };
    }
  };

  const activateSessionForUser = useCallback(
    async (user: UserAccount, rememberMe: boolean, verifiedProToken: string | null = null) => {
      await applyAuthPersistence(rememberMe);
      let dataset = await loadShopDataset(user.shopId);
      const today = todayIsoDate();
      const isVerifiedProOwner =
        Boolean(verifiedProToken) && isStrictProOwnerIdentity(user.email, user.mobile);

      if (!dataset) {
        const shop: Shop = {
          shopId: user.shopId,
          shopName: isVerifiedProOwner ? 'Nazim Ahmer Nagina (N.A GEMS)' : `${user.fullName} Gems & Jewellery`,
          ownerUid: user.uid,
          ownerName: user.fullName,
          ownerEmail: user.email,
          ownerMobile: user.mobile,
          plan: isVerifiedProOwner ? 'lifetime_pro' : 'trial',
          subscriptionStatus: isVerifiedProOwner ? 'active' : 'trial',
          trialStartDate: today,
          subscriptionStartDate: today,
          subscriptionEndDate: isVerifiedProOwner ? addDaysIsoDate(today, 36500) : addDaysIsoDate(today, 7),
          currentRatePkr: DEFAULT_CURRENT_RATE_PKR,
          defaultCdPercent: DEFAULT_CD_PERCENT,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        dataset = createStarterShopDataset(shop);
        await saveShopDataset(dataset);
      } else if (isVerifiedProOwner) {
        dataset = {
          ...dataset,
          shop: {
            ...dataset.shop,
            plan: 'lifetime_pro',
            subscriptionStatus: 'active',
            subscriptionEndDate: addDaysIsoDate(today, 36500),
            currentRatePkr: dataset.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
            defaultCdPercent: dataset.shop.defaultCdPercent ?? DEFAULT_CD_PERCENT,
          },
        };
        await saveShopDataset(dataset);
      }

      const updatedUser: UserAccount = {
        ...user,
        role: isVerifiedProOwner ? 'super_admin' : user.role === 'staff' ? 'staff' : 'shop_owner',
        rememberMe,
      };
      const accounts = await loadAccountsRegistry();
      const idx = accounts.findIndex((a) => a.uid === updatedUser.uid);
      if (idx >= 0) accounts[idx] = updatedUser;
      else accounts.push(updatedUser);
      await saveAccountsRegistry(accounts);

      // Keep Pro unlock token purely in React memory (never persisted in localStorage/sessionStorage)
      setProAuthToken(isVerifiedProOwner ? verifiedProToken : null);
      saveActiveSessionMeta(isVerifiedProOwner ? null : { uid: updatedUser.uid, shopId: updatedUser.shopId, rememberMe });
      setCurrentUser(updatedUser);
      setActiveShopDataset(dataset);
      setViewingShopId(dataset.shop.shopId);
      setExpiryWarningDismissed(false);
      await saveLastActivityTimestamp(updatedUser.uid, Date.now());
      if (updatedUser.biometricEnabled) {
        setIsAppLocked(true);
      } else {
        setIsAppLocked(false);
      }
      void refreshAdminOverview();
    },
    [refreshAdminOverview]
  );

  const loginWithEmail: AbmsContextValue['loginWithEmail'] = async (emailRaw, password, rememberMe) => {
    const email = emailRaw.trim().toLowerCase();
    if (!email || !password) return { ok: false, error: 'Please enter email address and password.' };

    // Strict exclusive Pro Owner gate
    if (email === SUPER_ADMIN_EMAIL) {
      const unlock = await verifyProOwnerOnServer({ channel: 'email', email, password });
      if (!unlock.ok) {
        return { ok: false, error: unlock.error };
      }
      const { account } = await ensureSuperAdminSeeded();
      if (navigator.onLine) {
        try {
          await signInWithEmailAndPassword(auth, email, password);
        } catch {
          // Firebase Email/Password sign-in optional fallback when Google Sign-In is primary
        }
      }
      await activateSessionForUser(account, rememberMe, unlock.token);
      return { ok: true };
    }

    await ensureSuperAdminSeeded();
    const accounts = await loadAccountsRegistry();
    const matched = accounts.find((a) => a.email.toLowerCase() === email);

    if (matched) {
      if (isSuperAdminIdentity(matched.email, matched.mobile)) {
        return { ok: false, error: 'Pro owner account must sign in using ahmer.iqbal.khan@gmail.com or +923320001602.' };
      }
      const hash = await sha256Hash(password);
      if (!matched.passwordHash || matched.passwordHash !== hash) {
        return { ok: false, error: 'Invalid email or password.' };
      }
      if (navigator.onLine) {
        try {
          await signInWithEmailAndPassword(auth, email, password);
        } catch {
          // local fallback
        }
      }
      await activateSessionForUser(matched, rememberMe, null);
      return { ok: true };
    }

    // Try Firebase Auth directly if non-owner user signed up on another device
    if (navigator.onLine) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const fbUid = cred.user.uid;
        const userSnap = await getDoc(doc(db, 'users', fbUid));
        const newAcc: UserAccount = userSnap.exists()
          ? (userSnap.data() as UserAccount)
          : {
              uid: fbUid,
              fullName: cred.user.displayName || email.split('@')[0],
              mobile: '+923000000000',
              email,
              shopId: generateId('shop'),
              role: 'shop_owner',
              passwordHash: await sha256Hash(password),
              biometricEnabled: false,
              lockTimerSeconds: 300,
              pinHash: '',
              screenCaptureBlocked: false,
              rememberMe,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
        await activateSessionForUser(newAcc, rememberMe, null);
        return { ok: true };
      } catch {
        // fall through
      }
    }

    return { ok: false, error: 'Account not found. Please Sign Up or continue with Google.' };
  };

  const loginWithMobilePassword: AbmsContextValue['loginWithMobilePassword'] = async (
    mobileRaw,
    password,
    rememberMe
  ) => {
    const mobile = normalizePakistanMobile(mobileRaw);
    if (!mobile || !password) return { ok: false, error: 'Enter +92 mobile number and password.' };

    // Strict exclusive Pro Owner gate
    if (mobile === SUPER_ADMIN_MOBILE) {
      const unlock = await verifyProOwnerOnServer({ channel: 'mobile', mobile, password });
      if (!unlock.ok) {
        return { ok: false, error: unlock.error };
      }
      const { account } = await ensureSuperAdminSeeded();
      if (navigator.onLine) {
        try {
          await signInWithEmailAndPassword(auth, SUPER_ADMIN_EMAIL, password);
        } catch {
          // local/offline fallback
        }
      }
      await activateSessionForUser(account, rememberMe, unlock.token);
      return { ok: true };
    }

    await ensureSuperAdminSeeded();
    const accounts = await loadAccountsRegistry();
    const matched = accounts.find((a) => normalizePakistanMobile(a.mobile) === mobile);
    if (!matched) {
      return { ok: false, error: 'Mobile number not registered. Please Sign Up first.' };
    }
    if (isSuperAdminIdentity(matched.email, matched.mobile)) {
      return { ok: false, error: 'Please sign in with the authorized Pro owner credentials.' };
    }
    const hash = await sha256Hash(password);
    if (!matched.passwordHash || matched.passwordHash !== hash) {
      return { ok: false, error: 'Incorrect password for this mobile number.' };
    }
    if (navigator.onLine && matched.email) {
      try {
        await signInWithEmailAndPassword(auth, matched.email, password);
      } catch {
        // local/offline fallback
      }
    }
    await activateSessionForUser(matched, rememberMe, null);
    return { ok: true };
  };

  const loginWithEmployeeCode: AbmsContextValue['loginWithEmployeeCode'] = async (codeRaw, rememberMe) => {
    const cleanCode = codeRaw.trim().toUpperCase();
    if (!cleanCode) return { ok: false, error: 'Enter Employee Access Code issued by your shop owner.' };

    await ensureSuperAdminSeeded();
    const localShops = await loadAllLocalShops();
    let matchedShopDs: ShopDataset | null = null;
    let matchedEmp: EmployeeAccessCode | null = null;

    for (const ds of localShops) {
      const found = (ds.employeeCodes || []).find(
        (ec) => ec.active && ec.code.trim().toUpperCase() === cleanCode
      );
      if (found) {
        matchedShopDs = ds;
        matchedEmp = found;
        break;
      }
    }

    if (!matchedShopDs || !matchedEmp) {
      return { ok: false, error: 'Invalid or deactivated Employee Access Code.' };
    }

    const nowIso = new Date().toISOString();
    const staffAccount: UserAccount = {
      uid: `staff_${matchedEmp.id}`,
      fullName: matchedEmp.employeeName,
      mobile: matchedShopDs.shop.ownerMobile,
      email: `staff+${matchedEmp.id}@staff.local`,
      shopId: matchedShopDs.shop.shopId,
      role: 'staff',
      passwordHash: '',
      biometricEnabled: false,
      lockTimerSeconds: 300,
      pinHash: '',
      screenCaptureBlocked: false,
      rememberMe,
      employeeCode: matchedEmp.code,
      allowedModules: matchedEmp.allowedModules,
      inventoryScope: matchedEmp.inventoryScope,
      allowedCategories: matchedEmp.allowedCategories,
      hideCostPrice: matchedEmp.hideCostPrice,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const accounts = await loadAccountsRegistry();
    const idx = accounts.findIndex((a) => a.uid === staffAccount.uid);
    if (idx >= 0) accounts[idx] = staffAccount;
    else accounts.push(staffAccount);
    await saveAccountsRegistry(accounts);

    await activateSessionForUser(staffAccount, rememberMe, null);
    return { ok: true };
  };

  const requestMobileOtp: AbmsContextValue['requestMobileOtp'] = async (mobileRaw) => {
    await ensureSuperAdminSeeded();
    const accounts = await loadAccountsRegistry();

    const mobile = normalizePakistanMobile(mobileRaw);
    if (!mobile || mobile.length < 12) {
      return { ok: false, error: 'Enter full +92 Pakistan mobile number.' };
    }
    if (mobile === SUPER_ADMIN_MOBILE) {
      return {
        ok: false,
        error: 'Pro Owner account (+923320001602) requires password login and cannot use OTP bypass or OTP reset.',
      };
    }
    const matched = accounts.find((a) => normalizePakistanMobile(a.mobile) === mobile);
    if (!matched) {
      return { ok: false, error: `No account found for ${mobile}. Please Sign Up first.` };
    }
    if (isSuperAdminIdentity(matched.email, matched.mobile)) {
      return { ok: false, error: 'Pro Owner account cannot use OTP login or reset.' };
    }
    const otp = generateFourDigitOtp();
    matched.resetOtpCode = otp;
    await saveAccountsRegistry(accounts);
    return { ok: true, otp };
  };

  const loginWithMobileOtp: AbmsContextValue['loginWithMobileOtp'] = async (mobileRaw, otp, rememberMe) => {
    const mobile = normalizePakistanMobile(mobileRaw);
    if (mobile === SUPER_ADMIN_MOBILE) {
      return { ok: false, error: 'Pro Owner account (+923320001602) must log in with Password.' };
    }
    const accounts = await loadAccountsRegistry();
    const matched = accounts.find((a) => normalizePakistanMobile(a.mobile) === mobile);
    if (!matched) return { ok: false, error: 'Mobile number not found. Please Sign Up first.' };
    if (isSuperAdminIdentity(matched.email, matched.mobile)) {
      return { ok: false, error: 'Pro Owner account must log in with Password.' };
    }
    if (!matched.resetOtpCode || matched.resetOtpCode !== otp.trim()) {
      return { ok: false, error: 'Invalid 4-digit OTP code. Click Send OTP first.' };
    }
    matched.resetOtpCode = undefined;
    await saveAccountsRegistry(accounts);
    await activateSessionForUser(matched, rememberMe, null);
    return { ok: true };
  };

  const loginWithGoogle: AbmsContextValue['loginWithGoogle'] = async (rememberMe) => {
    try {
      await applyAuthPersistence(rememberMe);
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const fbUser = cred.user;
      const email = (fbUser.email || '').trim().toLowerCase();
      const isOwner = email === SUPER_ADMIN_EMAIL && fbUser.emailVerified;

      const accounts = await loadAccountsRegistry();
      let matched = accounts.find((a) => a.email.toLowerCase() === email || a.uid === fbUser.uid);

      // Cross-device pull: if local device has no profile for this Google UID, fetch existing cloud profile first
      if (!matched && navigator.onLine) {
        try {
          const remoteUserSnap = await getDoc(doc(db, 'users', fbUser.uid));
          if (remoteUserSnap.exists()) {
            const rawUser = remoteUserSnap.data() as Record<string, unknown>;
            matched = {
              ...(rawUser as unknown as UserAccount),
              uid: fbUser.uid,
              rememberMe,
              createdAt:
                rawUser.createdAt instanceof Timestamp
                  ? rawUser.createdAt.toDate().toISOString()
                  : String(rawUser.createdAt || new Date().toISOString()),
              updatedAt:
                rawUser.updatedAt instanceof Timestamp
                  ? rawUser.updatedAt.toDate().toISOString()
                  : String(rawUser.updatedAt || new Date().toISOString()),
            };
          }
        } catch {
          // fallback to fresh local record below
        }
      }

      if (!matched) {
        const shopId = isOwner ? 'shop_na_gems_owner' : generateId('shop');
        const nowIso = new Date().toISOString();
        matched = {
          uid: fbUser.uid,
          fullName: fbUser.displayName || (isOwner ? 'Ahmer Iqbal' : email.split('@')[0]),
          mobile: isOwner ? SUPER_ADMIN_MOBILE : '+923000000000',
          email,
          shopId,
          role: isOwner ? 'super_admin' : 'shop_owner',
          passwordHash: '',
          biometricEnabled: false,
          lockTimerSeconds: 300,
          pinHash: '',
          screenCaptureBlocked: false,
          rememberMe,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      } else {
        matched = {
          ...matched,
          uid: fbUser.uid,
          role: isOwner ? 'super_admin' : 'shop_owner',
          mobile: isOwner ? SUPER_ADMIN_MOBILE : matched.mobile,
        };
      }

      if (isOwner) {
        // Still require verified Pro owner password before unlocking Pro session
        setPendingGoogleOwner(matched);
        return { ok: true, needsProPassword: true };
      }

      await activateSessionForUser(matched, rememberMe, null);
      const dataset = await loadShopDataset(matched.shopId);
      if (dataset) {
        const syncedShop: Shop = { ...dataset.shop, ownerUid: fbUser.uid };
        await enqueueSync({ shopId: matched.shopId, collection: 'shop', docId: matched.shopId, action: 'set', payload: syncedShop as unknown as Record<string, unknown> });
      }
      await enqueueSync({ shopId: matched.shopId, collection: 'user', docId: matched.uid, action: 'set', payload: matched as unknown as Record<string, unknown> });
      void flushSyncQueue();

      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Google Sign-In cancelled or failed.' };
    }
  };

  const completeGoogleProUnlock: AbmsContextValue['completeGoogleProUnlock'] = async (password, rememberMe) => {
    const ownerCandidate = pendingGoogleOwner;
    if (!ownerCandidate || !isStrictProOwnerIdentity(ownerCandidate.email, ownerCandidate.mobile)) {
      return { ok: false, error: 'No verified owner Google session found.' };
    }
    const unlock = await verifyProOwnerOnServer({
      channel: 'both',
      email: SUPER_ADMIN_EMAIL,
      mobile: SUPER_ADMIN_MOBILE,
      password,
    });
    if (!unlock.ok) {
      return { ok: false, error: unlock.error };
    }
    setPendingGoogleOwner(null);
    await activateSessionForUser(ownerCandidate, rememberMe, unlock.token);

    const dataset = await loadShopDataset(ownerCandidate.shopId);
    if (dataset) {
      await enqueueSync({ shopId: ownerCandidate.shopId, collection: 'shop', docId: ownerCandidate.shopId, action: 'set', payload: dataset.shop as unknown as Record<string, unknown> });
    }
    await enqueueSync({ shopId: ownerCandidate.shopId, collection: 'user', docId: ownerCandidate.uid, action: 'set', payload: ownerCandidate as unknown as Record<string, unknown> });
    void flushSyncQueue();

    return { ok: true };
  };

  const cancelPendingGoogleOwner: AbmsContextValue['cancelPendingGoogleOwner'] = async () => {
    setPendingGoogleOwner(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
  };

  const signupAccount: AbmsContextValue['signupAccount'] = async ({
    fullName,
    mobile: rawMobile,
    email: rawEmail,
    password,
    shopName,
    rememberMe,
  }) => {
    const email = rawEmail.trim().toLowerCase();
    const mobile = normalizePakistanMobile(rawMobile);
    if (!fullName.trim() || !mobile || !email || !password || !shopName.trim()) {
      return { ok: false, error: 'All fields (Full Name, Mobile, Email, Password, Shop Name) are mandatory.' };
    }
    if (password.length < 4) {
      return { ok: false, error: 'Password must be at least 4 characters.' };
    }
    if (isSuperAdminIdentity(email, mobile)) {
      return {
        ok: false,
        error: 'This email and mobile number belong exclusively to the licensed Pro Owner account. Please use Login.',
      };
    }

    const accounts = await loadAccountsRegistry();
    if (accounts.some((a) => a.email.toLowerCase() === email)) {
      return { ok: false, error: 'An account with this Email already exists.' };
    }
    if (accounts.some((a) => normalizePakistanMobile(a.mobile) === mobile)) {
      return { ok: false, error: 'An account with this Mobile Number already exists.' };
    }

    let uid = generateId('usr');
    if (navigator.onLine) {
      try {
        const fbCred = await createUserWithEmailAndPassword(auth, email, password);
        uid = fbCred.user.uid;
      } catch {
        // Offline / Email-Password disabled in Firebase console fallback
      }
    }

    const shopId = generateId('shop');
    const nowIso = new Date().toISOString();
    const today = todayIsoDate();

    const account: UserAccount = {
      uid,
      fullName: fullName.trim(),
      mobile,
      email,
      shopId,
      role: 'shop_owner',
      passwordHash: await sha256Hash(password),
      biometricEnabled: false,
      lockTimerSeconds: 300,
      pinHash: '',
      screenCaptureBlocked: false,
      rememberMe,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const shop: Shop = {
      shopId,
      shopName: shopName.trim(),
      ownerUid: uid,
      ownerName: fullName.trim(),
      ownerEmail: email,
      ownerMobile: mobile,
      plan: 'trial',
      subscriptionStatus: 'trial',
      trialStartDate: today,
      subscriptionStartDate: today,
      subscriptionEndDate: addDaysIsoDate(today, 7),
      currentRatePkr: DEFAULT_CURRENT_RATE_PKR,
      defaultCdPercent: DEFAULT_CD_PERCENT,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const starter = createStarterShopDataset(shop);
    await saveShopDataset(starter);
    accounts.push(account);
    await saveAccountsRegistry(accounts);

    await activateSessionForUser(account, rememberMe, null);
    await enqueueSync({ shopId, collection: 'shop', docId: shopId, action: 'set', payload: shop as unknown as Record<string, unknown> });
    await enqueueSync({ shopId, collection: 'user', docId: uid, action: 'set', payload: account as unknown as Record<string, unknown> });
    for (const item of starter.inventory) {
      await enqueueSync({ shopId, collection: 'inventory', docId: item.id, action: 'set', payload: item as unknown as Record<string, unknown> });
    }
    void flushSyncQueue();
    return { ok: true };
  };

  const sendEmailForgotPassword: AbmsContextValue['sendEmailForgotPassword'] = async (rawEmail) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email) return { ok: false, message: 'Enter your registered email address.' };
    if (email === SUPER_ADMIN_EMAIL) {
      return {
        ok: false,
        message: 'Pro Owner credentials are managed securely by the server administrator and cannot be reset publicly.',
      };
    }
    if (navigator.onLine) {
      try {
        await sendPasswordResetEmail(auth, email);
        return { ok: true, message: `Password reset link sent to ${email}. Check inbox & spam.` };
      } catch {
        // fallback message
      }
    }
    return {
      ok: true,
      message: `If ${email} is registered with Firebase Email Auth, a reset link will arrive shortly.`,
    };
  };

  const resetPasswordWithMobileOtp: AbmsContextValue['resetPasswordWithMobileOtp'] = async (
    rawMobile,
    otp,
    newPassword
  ) => {
    const mobile = normalizePakistanMobile(rawMobile);
    if (mobile === SUPER_ADMIN_MOBILE) {
      return {
        ok: false,
        message: 'Pro Owner account (+923320001602) cannot be reset via Mobile OTP.',
      };
    }
    if (!newPassword || newPassword.length < 4) {
      return { ok: false, message: 'New password must be at least 4 characters.' };
    }
    const accounts = await loadAccountsRegistry();
    const matched = accounts.find((a) => normalizePakistanMobile(a.mobile) === mobile);
    if (!matched) return { ok: false, message: 'Mobile number not found.' };
    if (isSuperAdminIdentity(matched.email, matched.mobile)) {
      return { ok: false, message: 'Pro Owner password cannot be reset via Mobile OTP.' };
    }
    if (!matched.resetOtpCode || matched.resetOtpCode !== otp.trim()) {
      return { ok: false, message: 'Invalid 4-digit OTP code.' };
    }
    matched.passwordHash = await sha256Hash(newPassword);
    matched.resetOtpCode = undefined;
    matched.updatedAt = new Date().toISOString();
    await saveAccountsRegistry(accounts);
    return { ok: true, message: 'Password updated successfully! You can now log in.' };
  };

  const logout = async () => {
    setProAuthToken(null);
    setPendingGoogleOwner(null);
    saveActiveSessionMeta(null);
    setCurrentUser(null);
    setActiveShopDataset(null);
    setViewingShopId('');
    setIsAppLocked(false);
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
  };

  const connectCloudSync: AbmsContextValue['connectCloudSync'] = async () => {
    if (!navigator.onLine) {
      return { ok: false, error: 'Internet connection required to link cloud sync.' };
    }
    const activeUser = currentUserRef.current;
    const activeDs = datasetRef.current;
    if (!activeUser || !activeDs) {
      return { ok: false, error: 'Please log in first before linking cloud sync.' };
    }
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const fbUser = cred.user;
      const fbEmail = (fbUser.email || '').trim().toLowerCase();

      // Prevent privilege escalation if non-owner session tries linking owner Google without Pro unlock
      if (!isStrictProOwnerIdentity(activeUser.email, activeUser.mobile) && fbEmail === SUPER_ADMIN_EMAIL) {
        await firebaseSignOut(auth);
        return {
          ok: false,
          error: 'This Google account belongs to the Pro Owner. Please sign in directly from Login screen.',
        };
      }

      const alignedShop: Shop = {
        ...activeDs.shop,
        ownerUid: isStrictProOwnerIdentity(activeUser.email, activeUser.mobile) ? activeDs.shop.ownerUid : fbUser.uid,
      };
      const alignedDs: ShopDataset = { ...activeDs, shop: alignedShop };
      await saveShopDataset(alignedDs);
      setActiveShopDataset(alignedDs);

      const alignedUser: UserAccount = {
        ...activeUser,
        uid: fbUser.uid,
      };
      const accounts = await loadAccountsRegistry();
      const nextAccounts = accounts.map((a) => (a.uid === activeUser.uid ? alignedUser : a));
      if (!nextAccounts.some((a) => a.uid === alignedUser.uid)) nextAccounts.push(alignedUser);
      await saveAccountsRegistry(nextAccounts);
      setCurrentUser(alignedUser);

      // Enqueue shop, user, and existing local items so cloud receives everything cleanly
      await enqueueSync({
        shopId: alignedShop.shopId,
        collection: 'shop',
        docId: alignedShop.shopId,
        action: 'set',
        payload: alignedShop as unknown as Record<string, unknown>,
      });
      await enqueueSync({
        shopId: alignedShop.shopId,
        collection: 'user',
        docId: alignedUser.uid,
        action: 'set',
        payload: alignedUser as unknown as Record<string, unknown>,
      });
      for (const item of alignedDs.inventory) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'inventory', docId: item.id, action: 'set', payload: item as unknown as Record<string, unknown> });
      }
      for (const cust of alignedDs.customers) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'customers', docId: cust.id, action: 'set', payload: cust as unknown as Record<string, unknown> });
      }
      for (const sup of alignedDs.suppliers) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'suppliers', docId: sup.id, action: 'set', payload: sup as unknown as Record<string, unknown> });
      }
      for (const inv of alignedDs.invoices) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'invoices', docId: inv.id, action: 'set', payload: inv as unknown as Record<string, unknown> });
      }
      for (const pur of alignedDs.purchases) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'purchases', docId: pur.id, action: 'set', payload: pur as unknown as Record<string, unknown> });
      }
      for (const po of alignedDs.purchaseOrders) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'purchaseOrders', docId: po.id, action: 'set', payload: po as unknown as Record<string, unknown> });
      }
      for (const sh of alignedDs.shipments) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'shipments', docId: sh.id, action: 'set', payload: sh as unknown as Record<string, unknown> });
      }
      for (const ke of alignedDs.khataEntries) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'khataEntries', docId: ke.id, action: 'set', payload: ke as unknown as Record<string, unknown> });
      }
      for (const pr of alignedDs.paymentReminders) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'paymentReminders', docId: pr.id, action: 'set', payload: pr as unknown as Record<string, unknown> });
      }
      for (const ec of alignedDs.employeeCodes) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'employeeCodes', docId: ec.id, action: 'set', payload: ec as unknown as Record<string, unknown> });
      }
      for (const ca of alignedDs.cashAccounts || []) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'cashAccounts', docId: ca.id, action: 'set', payload: ca as unknown as Record<string, unknown> });
      }
      for (const ex of alignedDs.notRefundedExpenses || []) {
        await enqueueSync({ shopId: alignedShop.shopId, collection: 'notRefundedExpenses', docId: ex.id, action: 'set', payload: ex as unknown as Record<string, unknown> });
      }

      await flushSyncQueue();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Cloud sync connection cancelled or failed.' };
    }
  };

  const unlockAppSuccess = useCallback(() => {
    setIsAppLocked(false);
    if (currentUserRef.current) {
      void saveLastActivityTimestamp(currentUserRef.current.uid, Date.now());
    }
  }, []);

  const lockAppNow = useCallback(() => {
    setIsAppLocked(true);
  }, []);

  const updateSecuritySettings: AbmsContextValue['updateSecuritySettings'] = async (patch) => {
    if (!currentUser) return;
    const accounts = await loadAccountsRegistry();
    const nextPinHash = patch.newPin ? await sha256Hash(patch.newPin) : currentUser.pinHash;
    const updated: UserAccount = {
      ...currentUser,
      biometricEnabled: patch.biometricEnabled ?? currentUser.biometricEnabled,
      biometricCredentialId: patch.biometricCredentialId ?? currentUser.biometricCredentialId,
      lockTimerSeconds: patch.lockTimerSeconds ?? currentUser.lockTimerSeconds,
      pinHash: nextPinHash,
      screenCaptureBlocked: patch.screenCaptureBlocked ?? currentUser.screenCaptureBlocked,
      updatedAt: new Date().toISOString(),
    };
    const idx = accounts.findIndex((a) => a.uid === updated.uid);
    if (idx >= 0) accounts[idx] = updated;
    else accounts.push(updated);
    await saveAccountsRegistry(accounts);
    setCurrentUser(updated);
    await enqueueSync({
      shopId: updated.shopId,
      collection: 'user',
      docId: updated.uid,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue();
  };

  const verifyUserPin: AbmsContextValue['verifyUserPin'] = async (pin) => {
    if (!currentUser) return false;
    if (!currentUser.pinHash) return false;
    const hash = await sha256Hash(pin.trim());
    return hash === currentUser.pinHash;
  };

  const persistDataset = useCallback(async (next: ShopDataset) => {
    setActiveShopDataset(next);
    await saveShopDataset(next);
  }, []);

  const updateShopRates: AbmsContextValue['updateShopRates'] = async (patch) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const now = new Date().toISOString();
    const updatedShop: Shop = {
      ...ds.shop,
      currentRatePkr:
        patch.currentRatePkr !== undefined
          ? Math.max(0, Number(patch.currentRatePkr) || 0)
          : ds.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
      defaultCdPercent:
        patch.defaultCdPercent !== undefined
          ? Math.max(0, Number(patch.defaultCdPercent) || 0)
          : ds.shop.defaultCdPercent ?? DEFAULT_CD_PERCENT,
      rmbRatePkr:
        patch.rmbRatePkr !== undefined
          ? Math.max(0, Number(patch.rmbRatePkr) || 0)
          : ds.shop.rmbRatePkr ?? ds.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
      aedRatePkr:
        patch.aedRatePkr !== undefined
          ? Math.max(0, Number(patch.aedRatePkr) || 0)
          : ds.shop.aedRatePkr ?? DEFAULT_AED_RATE_PKR,
      updatedAt: now,
    };
    await persistDataset({ ...ds, shop: updatedShop });
    setAllShops((prev) => prev.map((s) => (s.shopId === updatedShop.shopId ? updatedShop : s)));
    const q = await enqueueSync({
      shopId: updatedShop.shopId,
      collection: 'shop',
      docId: updatedShop.shopId,
      action: 'set',
      payload: updatedShop as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const saveInventoryItem: AbmsContextValue['saveInventoryItem'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const now = new Date().toISOString();
    const id = raw.id || generateId('sku');
    const existingIdx = ds.inventory.findIndex((x) => x.id === id);
    const prevItem = existingIdx >= 0 ? ds.inventory[existingIdx] : undefined;

    // Enforce locked purchaseRatePkr once saved (never allow overwrite after lock)
    const effectivePurchaseRate =
      prevItem?.purchaseRateLocked && prevItem.purchaseRatePkr !== undefined
        ? prevItem.purchaseRatePkr
        : Number(raw.purchaseRatePkr ?? prevItem?.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR);
    const hasRmbCosting =
      (Number(raw.itemAmountRmb) || 0) > 0 ||
      (Number(raw.batchFridgeRmb) || 0) > 0 ||
      (Number(raw.itemWeightKg) || 0) > 0 ||
      Boolean(prevItem?.purchaseRateLocked);

    const calc = computeRmbCosting({
      itemAmountRmb: Number(raw.itemAmountRmb ?? prevItem?.itemAmountRmb ?? 0),
      itemWeightKg: Number(raw.itemWeightKg ?? prevItem?.itemWeightKg ?? 0),
      batchFridgeRmb: Number(raw.batchFridgeRmb ?? prevItem?.batchFridgeRmb ?? 0),
      batchTotalWeightKg: Number(raw.batchTotalWeightKg ?? prevItem?.batchTotalWeightKg ?? 0),
      purchaseRatePkr: effectivePurchaseRate,
      profitPercent: Number(raw.profitPercent ?? prevItem?.profitPercent ?? DEFAULT_PROFIT_PERCENT),
      gPercent: Number(raw.gPercent ?? prevItem?.gPercent ?? DEFAULT_G_PERCENT),
      currentRatePkr: ds.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR,
    });

    const fullItem: InventoryItem = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      ...(hasRmbCosting
        ? {
            itemAmountRmb: Number(raw.itemAmountRmb ?? 0),
            itemWeightKg: Number(raw.itemWeightKg ?? 0),
            batchFridgeRmb: Number(raw.batchFridgeRmb ?? 0),
            batchTotalWeightKg: Number(raw.batchTotalWeightKg ?? 0),
            fridgePerKgRmb: calc.fridgePerKgRmb,
            fridgeForItemRmb: calc.fridgeForItemRmb,
            totalCostRmb: calc.totalCostRmb,
            purchaseRatePkr: effectivePurchaseRate,
            purchaseRateLocked: true,
            profitPercent: Number(raw.profitPercent ?? DEFAULT_PROFIT_PERCENT),
            gPercent: Number(raw.gPercent ?? DEFAULT_G_PERCENT),
            purchaseCostPkr: calc.purchaseCostPkr,
            purchaseTotalPkr: calc.purchaseTotalPkr,
          }
        : {}),
      createdAt: prevItem ? prevItem.createdAt : now,
      updatedAt: now,
    };
    const nextInv = [...ds.inventory];
    if (existingIdx >= 0) nextInv[existingIdx] = fullItem;
    else nextInv.unshift(fullItem);

    await persistDataset({ ...ds, inventory: nextInv });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'inventory',
      docId: fullItem.id,
      action: 'set',
      payload: fullItem as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deleteInventoryItems: AbmsContextValue['deleteInventoryItems'] = async (ids) => {
    const ds = datasetRef.current;
    if (!ds || ids.length === 0) return;
    const idSet = new Set(ids);
    const nextInv = ds.inventory.filter((x) => !idSet.has(x.id));
    await persistDataset({ ...ds, inventory: nextInv });
    let q = queueRef.current;
    for (const id of ids) {
      q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'inventory', docId: id, action: 'delete' });
    }
    void flushSyncQueue(q);
  };

  const saveCustomer: AbmsContextValue['saveCustomer'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('cust');
    const existingIdx = ds.customers.findIndex((c) => c.id === id);
    const full: Customer = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      allowAccess: raw.allowAccess ?? (existingIdx >= 0 ? ds.customers[existingIdx].allowAccess ?? true : true),
      createdAt: existingIdx >= 0 ? ds.customers[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const next = [...ds.customers];
    if (existingIdx >= 0) next[existingIdx] = full;
    else next.unshift(full);
    await persistDataset({ ...ds, customers: next });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'customers', docId: id, action: 'set', payload: full as unknown as Record<string, unknown> });
    void flushSyncQueue(q);
    return full;
  };

  const toggleCustomerAccess: AbmsContextValue['toggleCustomerAccess'] = async (customerId) => {
    const ds = datasetRef.current;
    const user = currentUserRef.current;
    if (!ds || !user) return;
    if ((user.email || '').trim().toLowerCase() !== SUPER_ADMIN_EMAIL) return;
    const existingCust = ds.customers.find((c) => c.id === customerId);
    if (!existingCust) return;
    const now = new Date().toISOString();
    const updatedCust: Customer = {
      ...existingCust,
      allowAccess: !(existingCust.allowAccess ?? true),
      updatedAt: now,
    };
    const next = ds.customers.map((c) => (c.id === customerId ? updatedCust : c));
    await persistDataset({ ...ds, customers: next });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'customers',
      docId: customerId,
      action: 'set',
      payload: updatedCust as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deleteCustomer: AbmsContextValue['deleteCustomer'] = async (id) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, customers: ds.customers.filter((c) => c.id !== id) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'customers', docId: id, action: 'delete' });
    void flushSyncQueue(q);
  };

  const saveSupplier: AbmsContextValue['saveSupplier'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('sup');
    const existingIdx = ds.suppliers.findIndex((s) => s.id === id);
    const full: Supplier = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      createdAt: existingIdx >= 0 ? ds.suppliers[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const next = [...ds.suppliers];
    if (existingIdx >= 0) next[existingIdx] = full;
    else next.unshift(full);
    await persistDataset({ ...ds, suppliers: next });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'suppliers', docId: id, action: 'set', payload: full as unknown as Record<string, unknown> });
    void flushSyncQueue(q);
    return full;
  };

  const deleteSupplier: AbmsContextValue['deleteSupplier'] = async (id) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, suppliers: ds.suppliers.filter((s) => s.id !== id) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'suppliers', docId: id, action: 'delete' });
    void flushSyncQueue(q);
  };

  const applyInvoiceStockDeduction = (inventory: InventoryItem[], inv: Invoice): InventoryItem[] => {
    if (inv.status !== 'DISPATCHED') return inventory;
    return inventory.map((sku) => {
      const matchedLines = inv.items.filter((li) => li.skuId === sku.skuId);
      if (matchedLines.length === 0) return sku;
      const totalSoldQty = matchedLines.reduce((sum, li) => sum + li.quantity, 0);
      if (sku.itemUnit === 'G') {
        return {
          ...sku,
          currentStockWeight: Number(Math.max(0, sku.currentStockWeight - totalSoldQty).toFixed(3)),
          updatedAt: new Date().toISOString(),
        };
      }
      return {
        ...sku,
        currentStockPieces: Math.max(0, sku.currentStockPieces - totalSoldQty),
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const saveInvoice: AbmsContextValue['saveInvoice'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('inv');
    const existingIdx = ds.invoices.findIndex((i) => i.id === id);
    if (existingIdx >= 0 && (ds.invoices[existingIdx].locked || ds.invoices[existingIdx].status === 'DISPATCHED')) {
      throw new Error('This Invoice is Dispatched / Printed, cannot be edited. Contact Admin for Return/Credit Note.');
    }

    const full: Invoice = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      locked: raw.status === 'DISPATCHED' ? true : raw.locked,
      dispatchedAt: raw.status === 'DISPATCHED' ? raw.dispatchedAt || now : undefined,
      createdAt: existingIdx >= 0 ? ds.invoices[existingIdx].createdAt : now,
      updatedAt: now,
    };

    const nextInvoices = [...ds.invoices];
    if (existingIdx >= 0) nextInvoices[existingIdx] = full;
    else nextInvoices.unshift(full);

    const wasAlreadyDispatched = existingIdx >= 0 && ds.invoices[existingIdx].status === 'DISPATCHED';
    const nextInv = !wasAlreadyDispatched && full.status === 'DISPATCHED' ? applyInvoiceStockDeduction(ds.inventory, full) : ds.inventory;

    await persistDataset({ ...ds, invoices: nextInvoices, inventory: nextInv });
    let q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'invoices',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    if (!wasAlreadyDispatched && full.status === 'DISPATCHED') {
      for (const line of full.items) {
        const modifiedSku = nextInv.find((s) => s.skuId === line.skuId);
        if (modifiedSku) {
          q = await enqueueSync({
            shopId: ds.shop.shopId,
            collection: 'inventory',
            docId: modifiedSku.id,
            action: 'set',
            payload: modifiedSku as unknown as Record<string, unknown>,
          });
        }
      }
    }
    void flushSyncQueue(q);
    return full;
  };

  const dispatchAndLockInvoice: AbmsContextValue['dispatchAndLockInvoice'] = async (invoiceId) => {
    const ds = datasetRef.current;
    if (!ds) return null;
    const idx = ds.invoices.findIndex((i) => i.id === invoiceId);
    if (idx < 0) return null;
    const existing = ds.invoices[idx];
    if (existing.locked && existing.status === 'DISPATCHED') {
      return existing;
    }
    const now = new Date().toISOString();
    const lockedInvoice: Invoice = {
      ...existing,
      status: 'DISPATCHED',
      locked: true,
      dispatchedAt: now,
      updatedAt: now,
    };
    const nextInvoices = [...ds.invoices];
    nextInvoices[idx] = lockedInvoice;
    const nextInventory = applyInvoiceStockDeduction(ds.inventory, lockedInvoice);
    await persistDataset({ ...ds, invoices: nextInvoices, inventory: nextInventory });

    let q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'invoices',
      docId: lockedInvoice.id,
      action: 'set',
      payload: lockedInvoice as unknown as Record<string, unknown>,
    });
    for (const line of lockedInvoice.items) {
      const modifiedSku = nextInventory.find((s) => s.skuId === line.skuId);
      if (modifiedSku) {
        q = await enqueueSync({
          shopId: ds.shop.shopId,
          collection: 'inventory',
          docId: modifiedSku.id,
          action: 'set',
          payload: modifiedSku as unknown as Record<string, unknown>,
        });
      }
    }
    void flushSyncQueue(q);
    return lockedInvoice;
  };

  const markInvoiceReminderDone: AbmsContextValue['markInvoiceReminderDone'] = async (invoiceId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const inv = ds.invoices.find((i) => i.id === invoiceId);
    if (!inv) return;
    const updated: Invoice = { ...inv, reminderDone: true, updatedAt: new Date().toISOString() };
    await persistDataset({ ...ds, invoices: ds.invoices.map((i) => (i.id === invoiceId ? updated : i)) });
    if (!inv.locked && inv.status === 'PENDING') {
      const q = await enqueueSync({
        shopId: ds.shop.shopId,
        collection: 'invoices',
        docId: invoiceId,
        action: 'set',
        payload: updated as unknown as Record<string, unknown>,
      });
      void flushSyncQueue(q);
    }
  };

  const deletePendingInvoice: AbmsContextValue['deletePendingInvoice'] = async (invoiceId) => {
    const ds = datasetRef.current;
    if (!ds) return { ok: false, error: 'No active shop.' };
    const found = ds.invoices.find((i) => i.id === invoiceId);
    if (!found) return { ok: false, error: 'Invoice not found.' };
    if (found.locked || found.status === 'DISPATCHED') {
      return {
        ok: false,
        error: 'This Invoice is Dispatched / Printed, cannot be deleted. Contact Admin for Return/Credit Note.',
      };
    }
    await persistDataset({ ...ds, invoices: ds.invoices.filter((i) => i.id !== invoiceId) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'invoices', docId: invoiceId, action: 'delete' });
    void flushSyncQueue(q);
    return { ok: true };
  };

  const createAdminCreditNote: AbmsContextValue['createAdminCreditNote'] = async ({ invoiceId, reason, items }) => {
    const ds = datasetRef.current;
    const user = currentUserRef.current;
    if (!ds || !user) return { ok: false, error: 'No active session.' };
    const isAdmin = isSuperAdminIdentity(user.email, user.mobile) || user.role === 'super_admin';
    if (!isAdmin) {
      return { ok: false, error: 'Only Admin can create a Return / Credit Note against a locked invoice.' };
    }
    const targetInv = ds.invoices.find((i) => i.id === invoiceId);
    if (!targetInv) return { ok: false, error: 'Target invoice not found.' };

    const creditAmount = items.reduce((s, x) => s + x.amount, 0);
    const note: CreditNote = {
      id: generateId('cn'),
      shopId: ds.shop.shopId,
      invoiceId: targetInv.id,
      orderNo: targetInv.orderNo,
      reason: reason.trim(),
      creditAmount,
      items,
      createdByEmail: user.email,
      createdAt: new Date().toISOString(),
    };

    // Return credited quantities back into current stock
    const nextInv = ds.inventory.map((sku) => {
      const returned = items.filter((li) => li.skuId === sku.skuId);
      if (returned.length === 0) return sku;
      const qtyReturned = returned.reduce((s, x) => s + x.quantity, 0);
      return sku.itemUnit === 'G'
        ? { ...sku, currentStockWeight: Number((sku.currentStockWeight + qtyReturned).toFixed(3)), updatedAt: new Date().toISOString() }
        : { ...sku, currentStockPieces: sku.currentStockPieces + qtyReturned, updatedAt: new Date().toISOString() };
    });

    await persistDataset({ ...ds, creditNotes: [note, ...ds.creditNotes], inventory: nextInv });
    let q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'creditNotes',
      docId: note.id,
      action: 'set',
      payload: note as unknown as Record<string, unknown>,
    });
    for (const line of items) {
      const mod = nextInv.find((s) => s.skuId === line.skuId);
      if (mod) {
        q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'inventory', docId: mod.id, action: 'set', payload: mod as unknown as Record<string, unknown> });
      }
    }
    void flushSyncQueue(q);
    return { ok: true, note };
  };

  const savePurchase: AbmsContextValue['savePurchase'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('pur');
    const fullPurchase: Purchase = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      createdAt: now,
      updatedAt: now,
    };

    let nextInventory = [...ds.inventory];
    const touchedSkus: InventoryItem[] = [];

    for (const line of fullPurchase.items) {
      const existingIdx = nextInventory.findIndex((s) => s.skuId === line.skuId);
      const lineHasRmb = (line.totalCostRmb ?? 0) > 0 || (line.itemAmountRmb ?? 0) > 0;
      if (existingIdx >= 0) {
        const prevSku = nextInventory[existingIdx];
        const lockedRate =
          prevSku.purchaseRateLocked && prevSku.purchaseRatePkr !== undefined
            ? prevSku.purchaseRatePkr
            : line.purchaseRatePkr ?? fullPurchase.purchaseRatePkr ?? prevSku.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR;
        const updatedSku: InventoryItem = {
          ...prevSku,
          currentStockWeight:
            line.itemUnit === 'G'
              ? Number((prevSku.currentStockWeight + line.qtyOrWeight).toFixed(3))
              : prevSku.currentStockWeight,
          currentStockPieces:
            line.itemUnit === 'Pcs' ? prevSku.currentStockPieces + line.qtyOrWeight : prevSku.currentStockPieces,
          costPrice: line.costPrice || prevSku.costPrice,
          recPurDate: fullPurchase.recPurDate || prevSku.recPurDate,
          batchNo: fullPurchase.batchNo || prevSku.batchNo,
          fridge: fullPurchase.fridge || prevSku.fridge,
          remarks: fullPurchase.remarks || prevSku.remarks,
          ...(lineHasRmb
            ? {
                itemAmountRmb: line.itemAmountRmb,
                itemWeightKg: line.itemWeightKg,
                batchFridgeRmb: fullPurchase.batchFridgeRmb ?? prevSku.batchFridgeRmb,
                batchTotalWeightKg: fullPurchase.batchTotalWeightKg ?? prevSku.batchTotalWeightKg,
                fridgePerKgRmb: fullPurchase.fridgePerKgRmb ?? prevSku.fridgePerKgRmb,
                fridgeForItemRmb: line.fridgeForItemRmb,
                totalCostRmb: line.totalCostRmb,
                purchaseRatePkr: lockedRate,
                purchaseRateLocked: true,
                profitPercent: line.profitPercent ?? prevSku.profitPercent ?? DEFAULT_PROFIT_PERCENT,
                gPercent: line.gPercent ?? prevSku.gPercent ?? DEFAULT_G_PERCENT,
                purchaseCostPkr: line.purchaseCostPkr,
                purchaseTotalPkr: line.purchaseTotalPkr,
              }
            : {}),
          updatedAt: now,
        };
        nextInventory[existingIdx] = updatedSku;
        touchedSkus.push(updatedSku);
      } else {
        const lineRate = line.purchaseRatePkr ?? fullPurchase.purchaseRatePkr ?? DEFAULT_PURCHASE_RATE_PKR;
        const newSku: InventoryItem = {
          id: generateId('sku'),
          shopId: ds.shop.shopId,
          skuId: line.skuId,
          skuName: line.skuName,
          size: line.size,
          category: line.category,
          subCategory: line.subCategory,
          color: line.color,
          shape: line.shape,
          oneTp: line.oneTp,
          itemUnit: line.itemUnit,
          batchNo: fullPurchase.batchNo,
          cent: line.cent,
          fridge: fullPurchase.fridge,
          openingWeight: 0,
          openingPieces: 0,
          currentStockWeight: line.itemUnit === 'G' ? line.qtyOrWeight : 0,
          currentStockPieces: line.itemUnit === 'Pcs' ? line.qtyOrWeight : 0,
          costPrice: line.costPrice,
          salePrice: Number((line.costPrice * 1.45 * 1.1).toFixed(2)),
          recPurDate: fullPurchase.recPurDate,
          remarks: fullPurchase.remarks,
          ...(lineHasRmb
            ? {
                itemAmountRmb: line.itemAmountRmb,
                itemWeightKg: line.itemWeightKg,
                batchFridgeRmb: fullPurchase.batchFridgeRmb,
                batchTotalWeightKg: fullPurchase.batchTotalWeightKg,
                fridgePerKgRmb: fullPurchase.fridgePerKgRmb,
                fridgeForItemRmb: line.fridgeForItemRmb,
                totalCostRmb: line.totalCostRmb,
                purchaseRatePkr: lineRate,
                purchaseRateLocked: true,
                profitPercent: line.profitPercent ?? DEFAULT_PROFIT_PERCENT,
                gPercent: line.gPercent ?? DEFAULT_G_PERCENT,
                purchaseCostPkr: line.purchaseCostPkr,
                purchaseTotalPkr: line.purchaseTotalPkr,
              }
            : {}),
          createdAt: now,
          updatedAt: now,
        };
        nextInventory = [newSku, ...nextInventory];
        touchedSkus.push(newSku);
      }
    }

    await persistDataset({
      ...ds,
      purchases: [fullPurchase, ...ds.purchases],
      inventory: nextInventory,
    });

    let q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'purchases',
      docId: fullPurchase.id,
      action: 'set',
      payload: fullPurchase as unknown as Record<string, unknown>,
    });
    for (const sku of touchedSkus) {
      q = await enqueueSync({
        shopId: ds.shop.shopId,
        collection: 'inventory',
        docId: sku.id,
        action: 'set',
        payload: sku as unknown as Record<string, unknown>,
      });
    }
    void flushSyncQueue(q);
    return fullPurchase;
  };

  const deletePurchase: AbmsContextValue['deletePurchase'] = async (purchaseId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, purchases: ds.purchases.filter((p) => p.id !== purchaseId) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'purchases', docId: purchaseId, action: 'delete' });
    void flushSyncQueue(q);
  };

  const savePurchaseOrder: AbmsContextValue['savePurchaseOrder'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('po');
    const existingIdx = (ds.purchaseOrders || []).findIndex((p) => p.id === id);
    const normalizedItems: PurchaseOrderLineItem[] = (raw.items || []).map((it) => {
      const orderQty = Math.max(0, Number(it.orderQty) || 0);
      const estimatedRatePkr = Math.max(0, Number(it.estimatedRatePkr) || 0);
      return {
        ...it,
        orderQty,
        receivedQty: Math.max(0, Number(it.receivedQty) || 0),
        estimatedRatePkr,
        amountPkr: Number((orderQty * estimatedRatePkr).toFixed(2)),
      };
    });
    const totalEstimatedAmount = Number(
      normalizedItems.reduce((s, x) => s + x.amountPkr, 0).toFixed(2)
    );
    const fullPo: PurchaseOrder = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      items: normalizedItems,
      totalEstimatedAmount,
      createdAt: existingIdx >= 0 ? ds.purchaseOrders[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.purchaseOrders || [])];
    if (existingIdx >= 0) nextList[existingIdx] = fullPo;
    else nextList.unshift(fullPo);
    await persistDataset({ ...ds, purchaseOrders: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'purchaseOrders',
      docId: fullPo.id,
      action: 'set',
      payload: fullPo as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return fullPo;
  };

  const updatePurchaseOrderStatus: AbmsContextValue['updatePurchaseOrderStatus'] = async (
    poId,
    patch
  ) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.purchaseOrders || []).find((p) => p.id === poId);
    if (!target) return;
    const updated: PurchaseOrder = {
      ...target,
      status: patch.status,
      followUpDate: patch.followUpDate ?? target.followUpDate,
      followUpNote: patch.followUpNote ?? target.followUpNote,
      updatedAt: new Date().toISOString(),
    };
    await persistDataset({
      ...ds,
      purchaseOrders: ds.purchaseOrders.map((p) => (p.id === poId ? updated : p)),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'purchaseOrders',
      docId: poId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const receivePurchaseOrderItems: AbmsContextValue['receivePurchaseOrderItems'] = async (
    poId,
    receivedMap
  ) => {
    const ds = datasetRef.current;
    if (!ds) return { updatedSkus: 0, createdSkus: 0 };
    const target = (ds.purchaseOrders || []).find((p) => p.id === poId);
    if (!target) return { updatedSkus: 0, createdSkus: 0 };

    const now = new Date().toISOString();
    const today = todayIsoDate();
    let nextInventory = [...ds.inventory];
    const touchedSkus: InventoryItem[] = [];
    let updatedSkus = 0;
    let createdSkus = 0;

    const updatedItems: PurchaseOrderLineItem[] = target.items.map((line) => {
      const addQty = Math.max(0, Number(receivedMap[line.id]) || 0);
      if (addQty <= 0) return line;

      const existingIdx = nextInventory.findIndex(
        (s) => s.skuId.trim().toLowerCase() === line.skuId.trim().toLowerCase()
      );

      if (existingIdx >= 0) {
        const prevSku = nextInventory[existingIdx];
        const updatedSku: InventoryItem = {
          ...prevSku,
          currentStockWeight:
            line.itemUnit === 'G'
              ? Number((prevSku.currentStockWeight + addQty).toFixed(3))
              : prevSku.currentStockWeight,
          currentStockPieces:
            line.itemUnit === 'Pcs'
              ? Number((prevSku.currentStockPieces + addQty).toFixed(2))
              : prevSku.currentStockPieces,
          costPrice: line.estimatedRatePkr > 0 ? line.estimatedRatePkr : prevSku.costPrice,
          recPurDate: today,
          updatedAt: now,
        };
        nextInventory[existingIdx] = updatedSku;
        touchedSkus.push(updatedSku);
        updatedSkus += 1;
      } else {
        const costVal = line.estimatedRatePkr > 0 ? line.estimatedRatePkr : 0;
        const newSku: InventoryItem = {
          id: generateId('sku'),
          shopId: ds.shop.shopId,
          skuId: line.skuId || `NA-NEW-${nextInventory.length + 101}`,
          skuName: line.skuName,
          size: line.size || '-',
          category: line.category || 'General',
          subCategory: '',
          color: line.color || '-',
          shape: '-',
          oneTp: 0,
          itemUnit: line.itemUnit,
          batchNo: target.poNo,
          cent: 0,
          fridge: '-',
          openingWeight: line.itemUnit === 'G' ? addQty : 0,
          openingPieces: line.itemUnit === 'Pcs' ? addQty : 0,
          currentStockWeight: line.itemUnit === 'G' ? addQty : 0,
          currentStockPieces: line.itemUnit === 'Pcs' ? addQty : 0,
          costPrice: costVal,
          salePrice: Number((costVal * 1.45).toFixed(2)),
          recPurDate: today,
          remarks: `From PO #${target.poNo}${line.note ? ` — ${line.note}` : ''}`,
          minStockLevel: line.minThreshold > 0 ? line.minThreshold : undefined,
          createdAt: now,
          updatedAt: now,
        };
        nextInventory = [newSku, ...nextInventory];
        touchedSkus.push(newSku);
        createdSkus += 1;
      }

      return {
        ...line,
        receivedQty: Number((line.receivedQty + addQty).toFixed(3)),
        isNewItem: false,
      };
    });

    const allFulfilled = updatedItems.every((it) => it.receivedQty >= it.orderQty);
    const anyReceived = updatedItems.some((it) => it.receivedQty > 0);
    const nextStatus: PurchaseOrderStatus = allFulfilled
      ? 'RECEIVED'
      : anyReceived
      ? 'PARTIAL_RECEIVED'
      : target.status;

    const updatedPo: PurchaseOrder = {
      ...target,
      items: updatedItems,
      status: nextStatus,
      updatedAt: now,
    };

    await persistDataset({
      ...ds,
      inventory: nextInventory,
      purchaseOrders: ds.purchaseOrders.map((p) => (p.id === poId ? updatedPo : p)),
    });

    let q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'purchaseOrders',
      docId: updatedPo.id,
      action: 'set',
      payload: updatedPo as unknown as Record<string, unknown>,
    });
    for (const sku of touchedSkus) {
      q = await enqueueSync({
        shopId: ds.shop.shopId,
        collection: 'inventory',
        docId: sku.id,
        action: 'set',
        payload: sku as unknown as Record<string, unknown>,
      });
    }
    void flushSyncQueue(q);
    return { updatedSkus, createdSkus };
  };

  const deletePurchaseOrder: AbmsContextValue['deletePurchaseOrder'] = async (poId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({
      ...ds,
      purchaseOrders: (ds.purchaseOrders || []).filter((p) => p.id !== poId),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'purchaseOrders',
      docId: poId,
      action: 'delete',
    });
    void flushSyncQueue(q);
  };

  const recordStockLoss: AbmsContextValue['recordStockLoss'] = async ({ skuId, quantity, reason, date }) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const skuIdx = ds.inventory.findIndex((s) => s.skuId === skuId);
    if (skuIdx < 0) return;
    const sku = ds.inventory[skuIdx];
    const now = new Date().toISOString();

    const loss: StockLoss = {
      id: generateId('loss'),
      shopId: ds.shop.shopId,
      skuId: sku.skuId,
      skuName: sku.skuName,
      itemUnit: sku.itemUnit,
      quantity,
      reason,
      date,
      createdAt: now,
    };

    const updatedSku: InventoryItem = {
      ...sku,
      currentStockWeight:
        sku.itemUnit === 'G' ? Number(Math.max(0, sku.currentStockWeight - quantity).toFixed(3)) : sku.currentStockWeight,
      currentStockPieces: sku.itemUnit === 'Pcs' ? Math.max(0, sku.currentStockPieces - quantity) : sku.currentStockPieces,
      updatedAt: now,
    };
    const nextInv = [...ds.inventory];
    nextInv[skuIdx] = updatedSku;
    await persistDataset({ ...ds, inventory: nextInv, stockLosses: [loss, ...ds.stockLosses] });

    let q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'stockLosses', docId: loss.id, action: 'set', payload: loss as unknown as Record<string, unknown> });
    q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'inventory', docId: updatedSku.id, action: 'set', payload: updatedSku as unknown as Record<string, unknown> });
    void flushSyncQueue(q);
  };

  // --- Shipments Actions ---
  const saveShipment: AbmsContextValue['saveShipment'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('shp');
    const existingIdx = (ds.shipments || []).findIndex((s) => s.id === id);
    const weightKg = Number(raw.weightKg) || 0;
    const ratePerKg = Number(raw.ratePerKg) || 0;
    const amountPkr = Number((weightKg * ratePerKg).toFixed(2));
    const full: Shipment = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      weightKg,
      ratePerKg,
      amountPkr,
      partyItems: Array.isArray(raw.partyItems) ? raw.partyItems : [],
      payments: Array.isArray(raw.payments) ? raw.payments : [],
      createdAt: existingIdx >= 0 ? ds.shipments[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.shipments || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.unshift(full);
    await persistDataset({ ...ds, shipments: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'shipments',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const deleteShipment: AbmsContextValue['deleteShipment'] = async (shipmentId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, shipments: (ds.shipments || []).filter((s) => s.id !== shipmentId) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'shipments', docId: shipmentId, action: 'delete' });
    void flushSyncQueue(q);
  };

  const updateShipmentStatus: AbmsContextValue['updateShipmentStatus'] = async (shipmentId, status) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.shipments || []).find((s) => s.id === shipmentId);
    if (!target) return;
    const updated: Shipment = { ...target, status, updatedAt: new Date().toISOString() };
    await persistDataset({ ...ds, shipments: ds.shipments.map((s) => (s.id === shipmentId ? updated : s)) });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'shipments',
      docId: shipmentId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const addShipmentPartyItem: AbmsContextValue['addShipmentPartyItem'] = async (shipmentId, item) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.shipments || []).find((s) => s.id === shipmentId);
    if (!target) return;
    const newItem: ShipmentPartyItem = {
      ...item,
      id: generateId('spi'),
      amount: Number(item.amount) || Number((item.weightKg * item.rate).toFixed(2)),
    };
    const updated: Shipment = {
      ...target,
      partyItems: [...(target.partyItems || []), newItem],
      updatedAt: new Date().toISOString(),
    };
    await persistDataset({ ...ds, shipments: ds.shipments.map((s) => (s.id === shipmentId ? updated : s)) });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'shipments',
      docId: shipmentId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const addShipmentPayment: AbmsContextValue['addShipmentPayment'] = async (shipmentId, payment) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.shipments || []).find((s) => s.id === shipmentId);
    if (!target) return;
    const newPay: ShipmentPayment = { ...payment, id: generateId('spay') };
    const updated: Shipment = {
      ...target,
      payments: [...(target.payments || []), newPay],
      updatedAt: new Date().toISOString(),
    };
    await persistDataset({ ...ds, shipments: ds.shipments.map((s) => (s.id === shipmentId ? updated : s)) });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'shipments',
      docId: shipmentId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  // --- Customer Khata Actions ---
  const saveKhataEntry: AbmsContextValue['saveKhataEntry'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('kh');
    const existingIdx = (ds.khataEntries || []).findIndex((e) => e.id === id);
    const full: KhataEntry = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      debit: Math.max(0, Number(raw.debit) || 0),
      credit: Math.max(0, Number(raw.credit) || 0),
      createdAt: existingIdx >= 0 ? ds.khataEntries[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.khataEntries || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.push(full);
    await persistDataset({ ...ds, khataEntries: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'khataEntries',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const deleteKhataEntry: AbmsContextValue['deleteKhataEntry'] = async (entryId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, khataEntries: (ds.khataEntries || []).filter((e) => e.id !== entryId) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'khataEntries', docId: entryId, action: 'delete' });
    void flushSyncQueue(q);
  };

  // --- Dashboard Payment Reminders ---
  const savePaymentReminder: AbmsContextValue['savePaymentReminder'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('rem');
    const existingIdx = (ds.paymentReminders || []).findIndex((r) => r.id === id);
    const full: PaymentReminder = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      done: raw.done ?? false,
      createdAt: existingIdx >= 0 ? ds.paymentReminders[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.paymentReminders || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.unshift(full);
    await persistDataset({ ...ds, paymentReminders: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'paymentReminders',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const markPaymentReminderDone: AbmsContextValue['markPaymentReminderDone'] = async (reminderId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.paymentReminders || []).find((r) => r.id === reminderId);
    if (!target) return;
    const now = new Date().toISOString();
    const updated: PaymentReminder = { ...target, done: true, doneAt: now, updatedAt: now };
    await persistDataset({
      ...ds,
      paymentReminders: ds.paymentReminders.map((r) => (r.id === reminderId ? updated : r)),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'paymentReminders',
      docId: reminderId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deletePaymentReminder: AbmsContextValue['deletePaymentReminder'] = async (reminderId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({
      ...ds,
      paymentReminders: (ds.paymentReminders || []).filter((r) => r.id !== reminderId),
    });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'paymentReminders', docId: reminderId, action: 'delete' });
    void flushSyncQueue(q);
  };

  // --- Employee Access Codes ---
  const saveEmployeeCode: AbmsContextValue['saveEmployeeCode'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('emp');
    const existingIdx = (ds.employeeCodes || []).findIndex((ec) => ec.id === id);
    const full: EmployeeAccessCode = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      code: raw.code.trim().toUpperCase(),
      createdAt: existingIdx >= 0 ? ds.employeeCodes[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.employeeCodes || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.unshift(full);
    await persistDataset({ ...ds, employeeCodes: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'employeeCodes',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const toggleEmployeeCode: AbmsContextValue['toggleEmployeeCode'] = async (id) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.employeeCodes || []).find((ec) => ec.id === id);
    if (!target) return;
    const updated: EmployeeAccessCode = {
      ...target,
      active: !target.active,
      updatedAt: new Date().toISOString(),
    };
    await persistDataset({
      ...ds,
      employeeCodes: ds.employeeCodes.map((ec) => (ec.id === id ? updated : ec)),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'employeeCodes',
      docId: id,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deleteEmployeeCode: AbmsContextValue['deleteEmployeeCode'] = async (id) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({ ...ds, employeeCodes: (ds.employeeCodes || []).filter((ec) => ec.id !== id) });
    const q = await enqueueSync({ shopId: ds.shop.shopId, collection: 'employeeCodes', docId: id, action: 'delete' });
    void flushSyncQueue(q);
  };

  // --- Amount In Hand (Cash Accounts) ---
  const saveCashAccount: AbmsContextValue['saveCashAccount'] = async ({
    id,
    group,
    name,
    initialBalancePkr,
  }) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const docId = id || generateId('cash');
    const existingIdx = (ds.cashAccounts || []).findIndex((c) => c.id === docId);
    const prev = existingIdx >= 0 ? ds.cashAccounts[existingIdx] : null;
    const initAmt = Math.max(0, Number(initialBalancePkr) || 0);
    const transactions: CashAccountTransaction[] = prev
      ? prev.transactions
      : initAmt > 0
      ? [
          {
            id: generateId('ctx'),
            date: todayIsoDate(),
            type: 'add',
            amountPkr: initAmt,
            note: 'Opening Balance',
            createdBy: currentUserRef.current?.fullName || 'Owner',
          },
        ]
      : [];

    const full: CashAccount = {
      id: docId,
      shopId: ds.shop.shopId,
      group,
      name: name.trim(),
      balancePkr: prev ? prev.balancePkr : initAmt,
      transactions,
      createdAt: prev ? prev.createdAt : now,
      updatedAt: now,
    };

    const nextList = [...(ds.cashAccounts || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.push(full);
    await persistDataset({ ...ds, cashAccounts: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'cashAccounts',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const adjustCashAccountBalance: AbmsContextValue['adjustCashAccountBalance'] = async (
    accountId,
    { type, amountPkr, date, note }
  ) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const amt = Math.max(0, Number(amountPkr) || 0);
    if (amt <= 0) return;
    const target = (ds.cashAccounts || []).find((c) => c.id === accountId);
    if (!target) return;

    const now = new Date().toISOString();
    const tx: CashAccountTransaction = {
      id: generateId('ctx'),
      date: date || todayIsoDate(),
      type,
      amountPkr: amt,
      note: note.trim() || (type === 'add' ? 'Amount Added' : 'Amount Removed'),
      createdBy: currentUserRef.current?.fullName || 'Owner',
    };
    const nextBalance =
      type === 'add'
        ? Number((target.balancePkr + amt).toFixed(2))
        : Number((target.balancePkr - amt).toFixed(2));
    const updated: CashAccount = {
      ...target,
      balancePkr: nextBalance,
      transactions: [tx, ...(target.transactions || [])],
      updatedAt: now,
    };
    await persistDataset({
      ...ds,
      cashAccounts: (ds.cashAccounts || []).map((c) => (c.id === accountId ? updated : c)),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'cashAccounts',
      docId: updated.id,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deleteCashAccount: AbmsContextValue['deleteCashAccount'] = async (accountId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({
      ...ds,
      cashAccounts: (ds.cashAccounts || []).filter((c) => c.id !== accountId),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'cashAccounts',
      docId: accountId,
      action: 'delete',
    });
    void flushSyncQueue(q);
  };

  // --- Not Refunded Expense Actions ---
  const saveExpenseEntry: AbmsContextValue['saveExpenseEntry'] = async (raw) => {
    const ds = datasetRef.current;
    if (!ds) throw new Error('No active shop');
    const now = new Date().toISOString();
    const id = raw.id || generateId('exp');
    const existingIdx = (ds.notRefundedExpenses || []).findIndex((e) => e.id === id);
    const full: NotRefundedExpense = {
      ...raw,
      id,
      shopId: ds.shop.shopId,
      amountPkr: Math.max(0, Number(raw.amountPkr) || 0),
      refunded: Boolean(raw.refunded),
      createdAt: existingIdx >= 0 ? ds.notRefundedExpenses[existingIdx].createdAt : now,
      updatedAt: now,
    };
    const nextList = [...(ds.notRefundedExpenses || [])];
    if (existingIdx >= 0) nextList[existingIdx] = full;
    else nextList.unshift(full);
    await persistDataset({ ...ds, notRefundedExpenses: nextList });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'notRefundedExpenses',
      docId: full.id,
      action: 'set',
      payload: full as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return full;
  };

  const markExpenseRefunded: AbmsContextValue['markExpenseRefunded'] = async (expenseId, refundedDate) => {
    const ds = datasetRef.current;
    if (!ds) return;
    const target = (ds.notRefundedExpenses || []).find((e) => e.id === expenseId);
    if (!target) return;
    const now = new Date().toISOString();
    const updated: NotRefundedExpense = {
      ...target,
      refunded: true,
      refundedDate: refundedDate || todayIsoDate(),
      updatedAt: now,
    };
    await persistDataset({
      ...ds,
      notRefundedExpenses: (ds.notRefundedExpenses || []).map((e) => (e.id === expenseId ? updated : e)),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'notRefundedExpenses',
      docId: expenseId,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const deleteExpenseEntry: AbmsContextValue['deleteExpenseEntry'] = async (expenseId) => {
    const ds = datasetRef.current;
    if (!ds) return;
    await persistDataset({
      ...ds,
      notRefundedExpenses: (ds.notRefundedExpenses || []).filter((e) => e.id !== expenseId),
    });
    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'notRefundedExpenses',
      docId: expenseId,
      action: 'delete',
    });
    void flushSyncQueue(q);
  };

  // --- Per-User Admin Allow Controls (Sensitive Screens) ---
  const hasScreenAccess: AbmsContextValue['hasScreenAccess'] = useCallback(
    (screen) => {
      if (!currentUser) return false;
      const isVerifiedOwner =
        Boolean(proAuthToken) && isStrictProOwnerIdentity(currentUser.email, currentUser.mobile);
      if (isVerifiedOwner) return true;
      const perms = activeShopDataset?.shop.screenPermissions || {};
      return Boolean(perms[currentUser.uid]?.[screen]);
    },
    [currentUser, proAuthToken, activeShopDataset]
  );

  const setUserScreenPermission: AbmsContextValue['setUserScreenPermission'] = async (
    targetUserKey,
    screen,
    allowed
  ) => {
    const ds = datasetRef.current;
    const user = currentUserRef.current;
    if (!ds || !user) return;
    const isVerifiedOwner =
      Boolean(proAuthToken) && isStrictProOwnerIdentity(user.email, user.mobile);
    if (!isVerifiedOwner) return;

    const currentMap = ds.shop.screenPermissions || {};
    const prevUserPerms = currentMap[targetUserKey] || {};
    const nextScreenPerms: Record<string, ScreenPermissionMap> = {
      ...currentMap,
      [targetUserKey]: {
        ...prevUserPerms,
        [screen]: allowed,
      },
    };
    const updatedShop: Shop = {
      ...ds.shop,
      screenPermissions: nextScreenPerms,
      updatedAt: new Date().toISOString(),
    };
    await persistDataset({ ...ds, shop: updatedShop });
    setAllShops((prev) => prev.map((s) => (s.shopId === updatedShop.shopId ? updatedShop : s)));
    const q = await enqueueSync({
      shopId: updatedShop.shopId,
      collection: 'shop',
      docId: updatedShop.shopId,
      action: 'set',
      payload: updatedShop as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const getScreenAccessUsersList: AbmsContextValue['getScreenAccessUsersList'] = useCallback(() => {
    const permsMap = activeShopDataset?.shop.screenPermissions || {};
    const map = new Map<
      string,
      { key: string; label: string; subtitle: string; permissions: ScreenPermissionMap }
    >();

    for (const u of allUsers) {
      if (isSuperAdminIdentity(u.email, u.mobile)) continue;
      map.set(u.uid, {
        key: u.uid,
        label: u.fullName || u.email || u.mobile,
        subtitle: u.role === 'staff' ? `Staff (${u.employeeCode || 'Code'})` : u.email || u.mobile,
        permissions: permsMap[u.uid] || {},
      });
    }

    for (const ec of activeShopDataset?.employeeCodes || []) {
      const staffUid = `staff_${ec.id}`;
      map.set(staffUid, {
        key: staffUid,
        label: `${ec.employeeName} (${ec.code})`,
        subtitle: `Employee Code · ${ec.active ? 'Active' : 'Disabled'}`,
        permissions: permsMap[staffUid] || {},
      });
    }

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [allUsers, activeShopDataset]);

  const submitSubscriptionPaymentProof: AbmsContextValue['submitSubscriptionPaymentProof'] = async ({
    plan,
    method,
    transactionId,
    screenshotDataUrl,
  }) => {
    const ds = datasetRef.current;
    const user = currentUserRef.current;
    if (!ds || !user) throw new Error('No active session');
    const now = new Date().toISOString();
    const proof: PaymentProof = {
      id: generateId('pay'),
      shopId: ds.shop.shopId,
      ownerName: user.fullName,
      ownerEmail: user.email,
      ownerMobile: user.mobile,
      plan,
      amountPkr: SUBSCRIPTION_PLANS[plan].pricePkr,
      method,
      transactionId: transactionId.trim(),
      screenshotDataUrl: screenshotDataUrl ? screenshotDataUrl.slice(0, 340000) : undefined,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const nextProofs = [proof, ...ds.paymentProofs];
    await persistDataset({ ...ds, paymentProofs: nextProofs });
    setAllPaymentProofs((prev) => [proof, ...prev]);

    const q = await enqueueSync({
      shopId: ds.shop.shopId,
      collection: 'paymentProofs',
      docId: proof.id,
      action: 'set',
      payload: proof as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
    return proof;
  };

  const adminUpdateShopSubscription: AbmsContextValue['adminUpdateShopSubscription'] = async ({
    shopId,
    plan,
    extendDays,
    setFreeLifetime,
  }) => {
    const today = todayIsoDate();
    let targetDataset = await loadShopDataset(shopId);
    const localShop = targetDataset?.shop || allShops.find((s) => s.shopId === shopId);
    if (!localShop) return;

    const currentEnd = localShop.subscriptionEndDate > today ? localShop.subscriptionEndDate : today;
    let nextPlan: SubscriptionPlan = plan;
    let nextEnd = localShop.subscriptionEndDate;
    if (setFreeLifetime || plan === 'lifetime_pro') {
      nextPlan = 'lifetime_pro';
      nextEnd = addDaysIsoDate(today, 36500);
    } else if (extendDays && extendDays > 0) {
      nextEnd = addDaysIsoDate(currentEnd, extendDays);
    } else if (plan === 'monthly') {
      nextEnd = addDaysIsoDate(today, 30);
    } else if (plan === 'yearly') {
      nextEnd = addDaysIsoDate(today, 365);
    }

    const updatedShop: Shop = {
      ...localShop,
      plan: nextPlan,
      subscriptionStatus: 'active',
      subscriptionStartDate: today,
      subscriptionEndDate: nextEnd,
      updatedAt: new Date().toISOString(),
    };

    if (targetDataset) {
      targetDataset = { ...targetDataset, shop: updatedShop };
      await saveShopDataset(targetDataset);
    }
    if (datasetRef.current?.shop.shopId === shopId) {
      setActiveShopDataset((prev) => (prev ? { ...prev, shop: updatedShop } : prev));
    }
    setAllShops((prev) => prev.map((s) => (s.shopId === shopId ? updatedShop : s)));

    const q = await enqueueSync({
      shopId,
      collection: 'shop',
      docId: shopId,
      action: 'set',
      payload: updatedShop as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const adminReviewPaymentProof: AbmsContextValue['adminReviewPaymentProof'] = async (proof, decision) => {
    const user = currentUserRef.current;
    if (!user) return;
    const updatedProof: PaymentProof = {
      ...proof,
      status: decision,
      reviewedBy: user.email || SUPER_ADMIN_EMAIL,
      updatedAt: new Date().toISOString(),
    };

    const targetDataset = await loadShopDataset(proof.shopId);
    if (targetDataset) {
      const nextProofs = targetDataset.paymentProofs.map((p) => (p.id === proof.id ? updatedProof : p));
      await saveShopDataset({ ...targetDataset, paymentProofs: nextProofs });
    }
    if (datasetRef.current?.shop.shopId === proof.shopId) {
      setActiveShopDataset((prev) =>
        prev ? { ...prev, paymentProofs: prev.paymentProofs.map((p) => (p.id === proof.id ? updatedProof : p)) } : prev
      );
    }
    setAllPaymentProofs((prev) => prev.map((p) => (p.id === proof.id ? updatedProof : p)));

    const q = await enqueueSync({
      shopId: proof.shopId,
      collection: 'paymentProofs',
      docId: proof.id,
      action: 'set',
      payload: updatedProof as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);

    if (decision === 'approved') {
      await adminUpdateShopSubscription({
        shopId: proof.shopId,
        plan: proof.plan,
        extendDays: proof.plan === 'yearly' ? 365 : 30,
      });
    }
  };

  const adminResetUserPassword: AbmsContextValue['adminResetUserPassword'] = async (uid, newPassword) => {
    const accounts = await loadAccountsRegistry();
    const idx = accounts.findIndex((a) => a.uid === uid);
    if (idx < 0) return;
    if (isSuperAdminIdentity(accounts[idx].email, accounts[idx].mobile)) return;
    const updated: UserAccount = {
      ...accounts[idx],
      passwordHash: await sha256Hash(newPassword),
      updatedAt: new Date().toISOString(),
    };
    accounts[idx] = updated;
    await saveAccountsRegistry(accounts);
    setAllUsers([...accounts]);
    if (currentUser?.uid === uid) setCurrentUser(updated);
    const q = await enqueueSync({
      shopId: updated.shopId,
      collection: 'user',
      docId: updated.uid,
      action: 'set',
      payload: updated as unknown as Record<string, unknown>,
    });
    void flushSyncQueue(q);
  };

  const switchViewingShop: AbmsContextValue['switchViewingShop'] = async (shopId) => {
    if (!currentUser || !isSuperAdminIdentity(currentUser.email, currentUser.mobile)) return;
    let ds = await loadShopDataset(shopId);
    if (!ds) {
      const targetShop = allShops.find((s) => s.shopId === shopId);
      if (targetShop) {
        ds = createStarterShopDataset(targetShop);
        // If online, pull shop collections
        if (navigator.onLine && auth.currentUser) {
          try {
            const [invS, custS, supS, invcS, cnS, purS, poS, lossS, payS, shpS, khS, remS, empS, cashS, expS] = await Promise.all([
              getDocs(collection(db, `shops/${shopId}/inventory`)),
              getDocs(collection(db, `shops/${shopId}/customers`)),
              getDocs(collection(db, `shops/${shopId}/suppliers`)),
              getDocs(collection(db, `shops/${shopId}/invoices`)),
              getDocs(collection(db, `shops/${shopId}/creditNotes`)),
              getDocs(collection(db, `shops/${shopId}/purchases`)),
              getDocs(collection(db, `shops/${shopId}/purchaseOrders`)),
              getDocs(collection(db, `shops/${shopId}/stockLosses`)),
              getDocs(collection(db, `shops/${shopId}/paymentProofs`)),
              getDocs(collection(db, `shops/${shopId}/shipments`)),
              getDocs(collection(db, `shops/${shopId}/khataEntries`)),
              getDocs(collection(db, `shops/${shopId}/paymentReminders`)),
              getDocs(collection(db, `shops/${shopId}/employeeCodes`)),
              getDocs(collection(db, `shops/${shopId}/cashAccounts`)),
              getDocs(collection(db, `shops/${shopId}/notRefundedExpenses`)),
            ]);
            ds = normalizeShopDataset({
              shop: targetShop,
              inventory: invS.docs.map((d) => d.data() as InventoryItem),
              customers: custS.docs.map((d) => d.data() as Customer),
              suppliers: supS.docs.map((d) => d.data() as Supplier),
              invoices: invcS.docs.map((d) => d.data() as Invoice),
              creditNotes: cnS.docs.map((d) => d.data() as CreditNote),
              purchases: purS.docs.map((d) => d.data() as Purchase),
              purchaseOrders: poS.docs.map((d) => d.data() as PurchaseOrder),
              stockLosses: lossS.docs.map((d) => d.data() as StockLoss),
              paymentProofs: payS.docs.map((d) => d.data() as PaymentProof),
              shipments: shpS.docs.map((d) => d.data() as Shipment),
              khataEntries: khS.docs.map((d) => d.data() as KhataEntry),
              paymentReminders: remS.docs.map((d) => d.data() as PaymentReminder),
              employeeCodes: empS.docs.map((d) => d.data() as EmployeeAccessCode),
              cashAccounts: cashS.docs.map((d) => d.data() as CashAccount),
              notRefundedExpenses: expS.docs.map((d) => d.data() as NotRefundedExpense),
            });
          } catch {
            // ignore
          }
        }
        await saveShopDataset(ds);
      }
    }
    if (ds) {
      setViewingShopId(shopId);
      setActiveShopDataset(normalizeShopDataset(ds));
    }
  };

  const subscriptionAccess = useMemo<SubscriptionAccessInfo>(() => {
    if (!currentUser) {
      return {
        isSuperAdmin: false,
        isPro: false,
        isExpired: true,
        showExpiryWarning: false,
        daysLeft: 0,
        statusLabel: 'Pro Version Locked',
      };
    }

    const isVerifiedProOwner =
      Boolean(proAuthToken) && isStrictProOwnerIdentity(currentUser.email, currentUser.mobile);

    if (isVerifiedProOwner) {
      return {
        isSuperAdmin: true,
        isPro: true,
        isExpired: false,
        showExpiryWarning: false,
        daysLeft: 36500,
        statusLabel: 'PRO - Unlocked (Owner Only)',
      };
    }

    // Subscribed shop employee session via owner-issued Access Code
    if (currentUser.role === 'staff' && currentUser.employeeCode) {
      return {
        isSuperAdmin: false,
        isPro: true,
        isExpired: false,
        showExpiryWarning: false,
        daysLeft: 30,
        statusLabel: `Staff Access (${currentUser.employeeCode})`,
      };
    }

    return {
      isSuperAdmin: false,
      isPro: false,
      isExpired: true,
      showExpiryWarning: false,
      daysLeft: 0,
      statusLabel: 'Pro Version Locked (Owner Only)',
    };
  }, [currentUser, proAuthToken]);

  const value: AbmsContextValue = {
    booting,
    currentUser,
    activeShopDataset,
    viewingShopId,
    subscriptionAccess,
    isOnline,
    isCloudConnected: Boolean(firebaseUser),
    isSyncing,
    pendingSyncCount: syncQueue.length,
    lastSyncedAt,
    isAppLocked,
    expiryWarningDismissed,
    dismissExpiryWarning: () => setExpiryWarningDismissed(true),
    themeMode,
    toggleThemeMode,
    allUsers,
    allShops,
    allPaymentProofs,
    pendingGoogleOwner,
    loginWithEmail,
    loginWithMobilePassword,
    loginWithEmployeeCode,
    requestMobileOtp,
    loginWithMobileOtp,
    loginWithGoogle,
    completeGoogleProUnlock,
    cancelPendingGoogleOwner,
    signupAccount,
    sendEmailForgotPassword,
    resetPasswordWithMobileOtp,
    logout,
    connectCloudSync,
    unlockAppSuccess,
    lockAppNow,
    updateSecuritySettings,
    verifyUserPin,
    updateShopRates,
    saveInventoryItem,
    deleteInventoryItems,
    saveCustomer,
    toggleCustomerAccess,
    deleteCustomer,
    saveSupplier,
    deleteSupplier,
    saveInvoice,
    dispatchAndLockInvoice,
    markInvoiceReminderDone,
    deletePendingInvoice,
    createAdminCreditNote,
    savePurchase,
    deletePurchase,
    savePurchaseOrder,
    updatePurchaseOrderStatus,
    receivePurchaseOrderItems,
    deletePurchaseOrder,
    recordStockLoss,
    saveShipment,
    deleteShipment,
    updateShipmentStatus,
    addShipmentPartyItem,
    addShipmentPayment,
    saveKhataEntry,
    deleteKhataEntry,
    savePaymentReminder,
    markPaymentReminderDone,
    deletePaymentReminder,
    saveEmployeeCode,
    toggleEmployeeCode,
    deleteEmployeeCode,
    saveCashAccount,
    adjustCashAccountBalance,
    deleteCashAccount,
    saveExpenseEntry,
    markExpenseRefunded,
    deleteExpenseEntry,
    hasScreenAccess,
    setUserScreenPermission,
    getScreenAccessUsersList,
    submitSubscriptionPaymentProof,
    adminReviewPaymentProof,
    adminUpdateShopSubscription,
    adminResetUserPassword,
    switchViewingShop,
    syncNow: () => flushSyncQueue(),
  };

  return <AbmsContext.Provider value={value}>{children}</AbmsContext.Provider>;
};

export function useAbms() {
  const ctx = useContext(AbmsContext);
  if (!ctx) throw new Error('useAbms must be used inside AbmsProvider');
  return ctx;
}
