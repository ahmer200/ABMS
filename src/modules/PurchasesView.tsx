import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  PackageCheck,
  PackagePlus,
  Phone,
  Plus,
  Printer,
  Save,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/AbmsBranding';
import { WhatsAppShareModal } from '../components/WhatsAppShareModal';
import { useAbms } from '../context/AbmsContext';
import {
  BUSINESS_INFO,
  DEFAULT_CURRENT_RATE_PKR,
  DEFAULT_G_PERCENT,
  DEFAULT_PROFIT_PERCENT,
  DEFAULT_PURCHASE_RATE_PKR,
  InventoryItem,
  ItemUnit,
  Purchase,
  PurchaseLineItem,
  PurchaseOrder,
  PurchaseOrderLineItem,
  PurchaseOrderStatus,
} from '../types/abms';
import { addDaysIsoDate, computeRmbCosting, formatMoneyPkr, formatQty, generateId, todayIsoDate } from '../utils/crypto';
import {
  exportReportTableExcel,
  exportReportTablePdf,
  PreparedWhatsAppShare,
  printReportHtml,
  shareReportOnWhatsApp,
} from '../utils/exporters';

function getLocalMidMs(iso?: string): number {
  const clean = (iso || '').slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
  }
  return 0;
}

function getPoUrgency(followUpDate: string, status: PurchaseOrderStatus) {
  if (status === 'RECEIVED' || status === 'CANCELLED') {
    return {
      rowClass: 'bg-[#0A1428] text-[#F8FAFC]',
      badgeClass:
        status === 'RECEIVED'
          ? 'bg-emerald-600 text-white font-bold'
          : 'bg-slate-600 text-white font-bold',
      badgeLabel: status === 'RECEIVED' ? 'RECEIVED' : 'CANCELLED',
    };
  }
  const todayMs = getLocalMidMs(todayIsoDate());
  const dueMs = getLocalMidMs(followUpDate);
  if (!dueMs) {
    return {
      rowClass: 'bg-[#0A1428] text-[#F8FAFC]',
      badgeClass: 'border border-[#D4AF37]/60 bg-[#12233F] text-[#F3CE68] font-bold',
      badgeLabel: status,
    };
  }
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
  if (diffDays === 1) {
    return {
      rowClass: 'bg-amber-950/55 border-l-4 border-amber-400 text-amber-100',
      badgeClass: 'bg-amber-400 text-[#0A1428] font-extrabold',
      badgeLabel: 'KAL FOLLOW-UP',
    };
  }
  if (diffDays === 0) {
    return {
      rowClass: 'abms-row-red bg-red-800/85 text-white',
      badgeClass: 'bg-red-500 text-white border border-red-200 font-extrabold',
      badgeLabel: 'AAJ - FOLLOW UP',
    };
  }
  if (diffDays < 0) {
    return {
      rowClass: 'abms-row-dark-red bg-[#580808] text-white',
      badgeClass: 'bg-[#3B0404] text-red-100 border border-red-400 font-extrabold',
      badgeLabel: `OVERDUE - ${Math.abs(diffDays)} Din`,
    };
  }
  return {
    rowClass: 'bg-[#0A1428] text-[#F8FAFC]',
    badgeClass: 'border border-[#D4AF37]/60 bg-[#12233F] text-[#F3CE68] font-bold',
    badgeLabel: `${status} · ${diffDays}d`,
  };
}

export const PurchasesView: React.FC = () => {
  const {
    activeShopDataset,
    savePurchase,
    deletePurchase,
    savePurchaseOrder,
    updatePurchaseOrderStatus,
    receivePurchaseOrderItems,
    deletePurchaseOrder,
  } = useAbms();

  const suppliers = activeShopDataset?.suppliers || [];
  const inventory = activeShopDataset?.inventory || [];
  const purchases = activeShopDataset?.purchases || [];
  const purchaseOrders = activeShopDataset?.purchaseOrders || [];
  const currentRatePkr = activeShopDataset?.shop.currentRatePkr ?? DEFAULT_CURRENT_RATE_PKR;

  const [sectionMode, setSectionMode] = useState<'po' | 'purchase_entry'>('po');
  const [toast, setToast] = useState<string | null>(null);
  const [waModalPrepared, setWaModalPrepared] = useState<PreparedWhatsAppShare | null>(null);

  // ==================== PURCHASE ORDER (PO) + LOW STOCK + FOLLOW-UP STATE ====================
  const [lowPcsLimit, setLowPcsLimit] = useState('10');
  const [lowWeightLimit, setLowWeightLimit] = useState('100');
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [poNo, setPoNo] = useState(() => `PO-${purchaseOrders.length + 101}`);
  const [poDate, setPoDate] = useState(todayIsoDate());
  const [poFollowUpDate, setPoFollowUpDate] = useState(() => addDaysIsoDate(todayIsoDate(), 3));
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poSupplierName, setPoSupplierName] = useState('');
  const [poSupplierMobile, setPoSupplierMobile] = useState('');
  const [poSupplierAddress, setPoSupplierAddress] = useState('');
  const [poStatus, setPoStatus] = useState<PurchaseOrderStatus>('ORDERED');
  const [poFollowUpNote, setPoFollowUpNote] = useState('');
  const [poDraftItems, setPoDraftItems] = useState<PurchaseOrderLineItem[]>([]);
  const [poFilterTab, setPoFilterTab] = useState<'active' | 'all' | 'received'>('active');
  const [poConfirmDeleteId, setPoConfirmDeleteId] = useState<string | null>(null);

  // PO Item Adder Mode: existing SKU vs Brand New Item
  const [poAddMode, setPoAddMode] = useState<'new_item' | 'existing_sku'>('new_item');
  const [poExistingSkuId, setPoExistingSkuId] = useState('');
  const [poNewSkuId, setPoNewSkuId] = useState(() => `NA-NEW-${inventory.length + 101}`);
  const [poItemName, setPoItemName] = useState('');
  const [poItemCategory, setPoItemCategory] = useState('');
  const [poItemSize, setPoItemSize] = useState('');
  const [poItemColor, setPoItemColor] = useState('');
  const [poItemUnit, setPoItemUnit] = useState<ItemUnit>('Pcs');
  const [poItemOrderQty, setPoItemOrderQty] = useState('10');
  const [poItemEstRate, setPoItemEstRate] = useState('');
  const [poItemNote, setPoItemNote] = useState('');

  // Receive Stock Modal
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});

  const lowPcsNum = Math.max(0, Number(lowPcsLimit) || 10);
  const lowWeightNum = Math.max(0, Number(lowWeightLimit) || 100);

  const lowStockItems = useMemo(() => {
    return inventory
      .map((item) => {
        const currentStock =
          item.itemUnit === 'G' ? item.currentStockWeight : item.currentStockPieces;
        const threshold =
          item.minStockLevel && item.minStockLevel > 0
            ? item.minStockLevel
            : item.itemUnit === 'G'
            ? lowWeightNum
            : lowPcsNum;
        const suggestedQty = Math.max(1, Number((threshold * 2 - currentStock).toFixed(2)));
        return {
          item,
          currentStock,
          threshold,
          suggestedQty,
          isLow: currentStock <= threshold,
        };
      })
      .filter((x) => x.isLow)
      .sort((a, b) => a.currentStock - b.currentStock);
  }, [inventory, lowPcsNum, lowWeightNum]);

  const activeFollowUpCount = useMemo(
    () =>
      purchaseOrders.filter((po) => po.status !== 'RECEIVED' && po.status !== 'CANCELLED').length,
    [purchaseOrders]
  );

  const filteredPOs = useMemo(() => {
    return purchaseOrders
      .filter((po) => {
        if (poFilterTab === 'active') {
          return po.status !== 'RECEIVED' && po.status !== 'CANCELLED';
        }
        if (poFilterTab === 'received') {
          return po.status === 'RECEIVED' || po.status === 'CANCELLED';
        }
        return true;
      })
      .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));
  }, [purchaseOrders, poFilterTab]);

  const handleChoosePoSupplier = (id: string) => {
    setPoSupplierId(id);
    const sup = suppliers.find((s) => s.id === id);
    if (sup) {
      setPoSupplierName(sup.name);
      setPoSupplierMobile(sup.mobile);
      setPoSupplierAddress(sup.address);
    }
  };

  const addLowStockItemToDraft = (entry: {
    item: InventoryItem;
    currentStock: number;
    threshold: number;
    suggestedQty: number;
  }) => {
    const existing = poDraftItems.find((x) => x.skuId === entry.item.skuId);
    if (existing) {
      setToast(`${entry.item.skuName} pehle se PO list me shamil hai.`);
      return;
    }
    const line: PurchaseOrderLineItem = {
      id: generateId('pol'),
      skuId: entry.item.skuId,
      skuName: entry.item.skuName,
      isNewItem: false,
      category: entry.item.category || 'General',
      size: entry.item.size || '',
      color: entry.item.color || '',
      itemUnit: entry.item.itemUnit,
      currentStock: entry.currentStock,
      minThreshold: entry.threshold,
      orderQty: entry.suggestedQty,
      receivedQty: 0,
      estimatedRatePkr: entry.item.costPrice || 0,
      amountPkr: Number((entry.suggestedQty * (entry.item.costPrice || 0)).toFixed(2)),
      note: 'Low Stock Restock',
    };
    setPoDraftItems((prev) => [...prev, line]);
  };

  const handleAddAllLowStockToDraft = () => {
    if (lowStockItems.length === 0) {
      setToast('Koi bhi item abhi Low Stock limit se neeche nahi hai.');
      return;
    }
    let added = 0;
    const existingIds = new Set(poDraftItems.map((x) => x.skuId));
    const additions: PurchaseOrderLineItem[] = [];
    for (const entry of lowStockItems) {
      if (existingIds.has(entry.item.skuId)) continue;
      added += 1;
      additions.push({
        id: generateId('pol'),
        skuId: entry.item.skuId,
        skuName: entry.item.skuName,
        isNewItem: false,
        category: entry.item.category || 'General',
        size: entry.item.size || '',
        color: entry.item.color || '',
        itemUnit: entry.item.itemUnit,
        currentStock: entry.currentStock,
        minThreshold: entry.threshold,
        orderQty: entry.suggestedQty,
        receivedQty: 0,
        estimatedRatePkr: entry.item.costPrice || 0,
        amountPkr: Number((entry.suggestedQty * (entry.item.costPrice || 0)).toFixed(2)),
        note: 'Low Stock Restock',
      });
    }
    if (additions.length > 0) {
      setPoDraftItems((prev) => [...prev, ...additions]);
      setToast(`${added} Low Stock items Purchase Order list me add ho gaye.`);
    } else {
      setToast('Tamam Low Stock items pehle se PO draft me maujood hain.');
    }
  };

  const handleAddCustomOrExistingItemToPo = () => {
    const qty = Math.max(0, Number(poItemOrderQty) || 0);
    const estRate = Math.max(0, Number(poItemEstRate) || 0);

    if (poAddMode === 'existing_sku') {
      const sku = inventory.find((x) => x.skuId === poExistingSkuId);
      if (!sku || qty <= 0) {
        setToast('Existing SKU select karein aur Order Quantity darj karein.');
        return;
      }
      const cur = sku.itemUnit === 'G' ? sku.currentStockWeight : sku.currentStockPieces;
      const line: PurchaseOrderLineItem = {
        id: generateId('pol'),
        skuId: sku.skuId,
        skuName: sku.skuName,
        isNewItem: false,
        category: sku.category || 'General',
        size: sku.size || '',
        color: sku.color || '',
        itemUnit: sku.itemUnit,
        currentStock: cur,
        minThreshold: sku.minStockLevel ?? (sku.itemUnit === 'G' ? lowWeightNum : lowPcsNum),
        orderQty: qty,
        receivedQty: 0,
        estimatedRatePkr: estRate || sku.costPrice || 0,
        amountPkr: Number((qty * (estRate || sku.costPrice || 0)).toFixed(2)),
        note: poItemNote.trim() || undefined,
      };
      setPoDraftItems((prev) => [...prev, line]);
      setPoExistingSkuId('');
      setPoItemOrderQty('10');
      setPoItemEstRate('');
      setPoItemNote('');
      return;
    }

    // Brand New Item Order
    if (!poItemName.trim() || qty <= 0) {
      setToast('New Item ka naam aur Order Quantity zaroor likhein.');
      return;
    }
    const line: PurchaseOrderLineItem = {
      id: generateId('pol'),
      skuId: poNewSkuId.trim() || `NA-NEW-${inventory.length + poDraftItems.length + 101}`,
      skuName: poItemName.trim(),
      isNewItem: true,
      category: poItemCategory.trim() || 'New Arrival',
      size: poItemSize.trim() || '-',
      color: poItemColor.trim() || '-',
      itemUnit: poItemUnit,
      currentStock: 0,
      minThreshold: poItemUnit === 'G' ? lowWeightNum : lowPcsNum,
      orderQty: qty,
      receivedQty: 0,
      estimatedRatePkr: estRate,
      amountPkr: Number((qty * estRate).toFixed(2)),
      note: poItemNote.trim() || 'New Item Order',
    };
    setPoDraftItems((prev) => [...prev, line]);
    setPoNewSkuId(`NA-NEW-${inventory.length + poDraftItems.length + 102}`);
    setPoItemName('');
    setPoItemCategory('');
    setPoItemSize('');
    setPoItemColor('');
    setPoItemOrderQty('10');
    setPoItemEstRate('');
    setPoItemNote('');
  };

  const poDraftTotal = useMemo(
    () => Number(poDraftItems.reduce((s, it) => s + it.orderQty * it.estimatedRatePkr, 0).toFixed(2)),
    [poDraftItems]
  );

  const handleSavePurchaseOrder = async () => {
    if (!poSupplierName.trim() || poDraftItems.length === 0) {
      setToast('Supplier ka naam likhein aur kam az kam 1 item PO list me add karein.');
      return;
    }
    const saved = await savePurchaseOrder({
      id: editingPoId || undefined,
      poNo: poNo.trim() || `PO-${purchaseOrders.length + 101}`,
      date: poDate,
      followUpDate: poFollowUpDate || addDaysIsoDate(poDate, 3),
      supplierId: poSupplierId || undefined,
      supplierName: poSupplierName.trim(),
      supplierMobile: poSupplierMobile.trim(),
      supplierAddress: poSupplierAddress.trim() || undefined,
      status: poStatus,
      followUpNote: poFollowUpNote.trim() || undefined,
      items: poDraftItems,
      totalEstimatedAmount: poDraftTotal,
    });
    setToast(`Purchase Order #${saved.poNo} save ho gaya aur Follow-Up board me shamil hai!`);
    setEditingPoId(null);
    setPoNo(`PO-${purchaseOrders.length + 102}`);
    setPoSupplierId('');
    setPoSupplierName('');
    setPoSupplierMobile('');
    setPoSupplierAddress('');
    setPoFollowUpNote('');
    setPoDraftItems([]);
  };

  const handleLoadPoForEdit = (po: PurchaseOrder) => {
    setEditingPoId(po.id);
    setPoNo(po.poNo);
    setPoDate(po.date);
    setPoFollowUpDate(po.followUpDate);
    setPoSupplierId(po.supplierId || '');
    setPoSupplierName(po.supplierName);
    setPoSupplierMobile(po.supplierMobile);
    setPoSupplierAddress(po.supplierAddress || '');
    setPoStatus(po.status);
    setPoFollowUpNote(po.followUpNote || '');
    setPoDraftItems(po.items);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenReceiveModal = (po: PurchaseOrder) => {
    const initialMap: Record<string, string> = {};
    po.items.forEach((it) => {
      const remaining = Math.max(0, Number((it.orderQty - it.receivedQty).toFixed(2)));
      initialMap[it.id] = String(remaining);
    });
    setReceiveQtyMap(initialMap);
    setReceivingPo(po);
  };

  const handleConfirmReceiveStock = async () => {
    if (!receivingPo) return;
    const numericMap: Record<string, number> = {};
    Object.entries(receiveQtyMap).forEach(([lineId, val]) => {
      numericMap[lineId] = Math.max(0, Number(val) || 0);
    });
    const res = await receivePurchaseOrderItems(receivingPo.id, numericMap);
    setReceivingPo(null);
    setToast(
      `PO #${receivingPo.poNo} stock receive ho gaya! ${res.updatedSkus} existing SKUs update aur ${res.createdSkus} new items Inventory me add ho gaye.`
    );
  };

  const handleSharePoWhatsApp = async (po: PurchaseOrder) => {
    const headers = ['SKU / Tag', 'Item Name', 'Unit', 'Order Qty', 'Est Rate', 'Amount', 'Note'];
    const rows: Array<Array<string | number>> = po.items.map((it) => [
      it.isNewItem ? `NEW (${it.skuId})` : it.skuId,
      it.skuName,
      it.itemUnit,
      formatQty(it.orderQty),
      formatMoneyPkr(it.estimatedRatePkr),
      formatMoneyPkr(it.amountPkr),
      it.note || '-',
    ]);
    rows.push(['TOTAL', `${po.items.length} Items`, '', '', '', formatMoneyPkr(po.totalEstimatedAmount), po.status]);

    const outcome = await shareReportOnWhatsApp({
      title: `Purchase Order #${po.poNo} — ${po.supplierName}`,
      subtitle: `Date: ${po.date} | Follow-Up: ${po.followUpDate} | Status: ${po.status}`,
      summary:
        `Supplier: ${po.supplierName}${po.supplierMobile ? ` (${po.supplierMobile})` : ''}\n` +
        `Items Count: ${po.items.length}\n` +
        `Est. Total: PKR ${formatMoneyPkr(po.totalEstimatedAmount)}\n` +
        (po.followUpNote ? `Note: ${po.followUpNote}\n` : '') +
        `From: ${BUSINESS_INFO.companyName}`,
      headers,
      rows,
      filename: `ABMS_PO_${po.poNo}`,
    });

    if (outcome.mode === 'shared') {
      setToast(`PO #${po.poNo} 8K HD JPEG WhatsApp par share ho gaya.`);
    } else if (outcome.prepared) {
      setWaModalPrepared(outcome.prepared);
    }
  };

  // ==================== EXISTING PURCHASE ENTRY (STOCK IN) STATE ====================
  const [supSearch, setSupSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierMobile, setSupplierMobile] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [purchaseInvoiceNo, setPurchaseInvoiceNo] = useState('');
  const [recPurDate, setRecPurDate] = useState(todayIsoDate());
  const [batchNo, setBatchNo] = useState('');
  const [fridge, setFridge] = useState('');
  const [remarks, setRemarks] = useState('');

  const toNum = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  // Batch RMB Fridge + Rate fields
  const [batchFridgeRmb, setBatchFridgeRmb] = useState('');
  const [batchTotalWeightKg, setBatchTotalWeightKg] = useState('');
  const [purchaseRatePkr, setPurchaseRatePkr] = useState(String(DEFAULT_PURCHASE_RATE_PKR));

  // Item line state
  const [skuMode, setSkuMode] = useState<'existing' | 'new'>('existing');
  const [selectedExistingSkuId, setSelectedExistingSkuId] = useState('');
  const [newSkuId, setNewSkuId] = useState(`NA-SKU-${inventory.length + 201}`);
  const [skuName, setSkuName] = useState('');
  const [size, setSize] = useState('');
  const [category, setCategory] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [color, setColor] = useState('');
  const [shape, setShape] = useState('');
  const [oneTp, setOneTp] = useState('');
  const [itemUnit, setItemUnit] = useState<ItemUnit>('Pcs');
  const [qtyOrWeight, setQtyOrWeight] = useState('');
  const [cent, setCent] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [itemAmountRmb, setItemAmountRmb] = useState('');
  const [itemWeightKg, setItemWeightKg] = useState('');
  const [profitPercent, setProfitPercent] = useState(String(DEFAULT_PROFIT_PERCENT));
  const [gPercent, setGPercent] = useState(String(DEFAULT_G_PERCENT));

  const [cart, setCart] = useState<PurchaseLineItem[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // History filters
  const [histDate, setHistDate] = useState('');
  const [histSupplier, setHistSupplier] = useState('');
  const [histSku, setHistSku] = useState('');

  const filteredSuppliers = useMemo(() => {
    const q = supSearch.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) => s.name.toLowerCase().includes(q) || s.mobile.includes(q));
  }, [suppliers, supSearch]);

  const handleChooseSupplier = (id: string) => {
    setSupplierId(id);
    const sup = suppliers.find((s) => s.id === id);
    if (sup) {
      setSupplierName(sup.name);
      setSupplierMobile(sup.mobile);
      setSupplierAddress(sup.address);
    }
  };

  const handleChooseExistingSku = (skuId: string) => {
    setSelectedExistingSkuId(skuId);
    const sku = inventory.find((x) => x.skuId === skuId);
    if (sku) {
      setSkuName(sku.skuName);
      setSize(sku.size);
      setCategory(sku.category);
      setSubCategory(sku.subCategory);
      setColor(sku.color);
      setShape(sku.shape);
      setOneTp(sku.oneTp ? String(sku.oneTp) : '');
      setItemUnit(sku.itemUnit);
      setCent(sku.cent ? String(sku.cent) : '');
      setCostPrice(sku.costPrice ? String(sku.costPrice) : '');
    }
  };

  const itemAmountRmbNum = toNum(itemAmountRmb);
  const itemWeightKgNum = toNum(itemWeightKg);
  const batchFridgeRmbNum = toNum(batchFridgeRmb);
  const batchTotalWeightKgNum = toNum(batchTotalWeightKg);
  const purchaseRatePkrNum = toNum(purchaseRatePkr);
  const profitPercentNum = toNum(profitPercent);
  const gPercentNum = toNum(gPercent);
  const qtyOrWeightNum = toNum(qtyOrWeight);
  const costPriceNum = toNum(costPrice);

  const rmbCalc = useMemo(
    () =>
      computeRmbCosting({
        itemAmountRmb: itemAmountRmbNum,
        itemWeightKg: itemWeightKgNum,
        batchFridgeRmb: batchFridgeRmbNum,
        batchTotalWeightKg: batchTotalWeightKgNum,
        purchaseRatePkr: purchaseRatePkrNum,
        profitPercent: profitPercentNum,
        gPercent: gPercentNum,
        currentRatePkr,
      }),
    [
      itemAmountRmbNum,
      itemWeightKgNum,
      batchFridgeRmbNum,
      batchTotalWeightKgNum,
      purchaseRatePkrNum,
      profitPercentNum,
      gPercentNum,
      currentRatePkr,
    ]
  );

  const handleAddToPurchase = () => {
    const finalSkuId = skuMode === 'existing' ? selectedExistingSkuId : newSkuId.trim();
    if (!finalSkuId || !skuName.trim() || qtyOrWeightNum <= 0) {
      setToast('Select existing SKU or enter New SKU details and quantity.');
      return;
    }
    const useRmb = itemAmountRmbNum > 0 || itemWeightKgNum > 0;
    const effectiveLineCostPkr = useRmb
      ? rmbCalc.purchaseCostPkr
      : Number((qtyOrWeightNum * costPriceNum).toFixed(2));
    const effectiveUnitCost =
      useRmb && qtyOrWeightNum > 0
        ? Number((rmbCalc.purchaseCostPkr / qtyOrWeightNum).toFixed(2))
        : costPriceNum;

    const line: PurchaseLineItem = {
      id: generateId('purl'),
      skuId: finalSkuId,
      skuName: skuName.trim(),
      size,
      category,
      subCategory,
      color,
      shape,
      oneTp: toNum(oneTp),
      itemUnit,
      qtyOrWeight: qtyOrWeightNum,
      cent: toNum(cent),
      costPrice: effectiveUnitCost,
      amount: effectiveLineCostPkr,
      ...(useRmb
        ? {
            itemAmountRmb: itemAmountRmbNum,
            itemWeightKg: itemWeightKgNum,
            fridgeForItemRmb: rmbCalc.fridgeForItemRmb,
            totalCostRmb: rmbCalc.totalCostRmb,
            purchaseRatePkr: purchaseRatePkrNum,
            profitPercent: profitPercentNum,
            gPercent: gPercentNum,
            purchaseCostPkr: rmbCalc.purchaseCostPkr,
            purchaseTotalPkr: rmbCalc.purchaseTotalPkr,
          }
        : {}),
    };
    setCart((prev) => [...prev, line]);
    setQtyOrWeight('');
    setCostPrice('');
    setItemAmountRmb('');
    setItemWeightKg('');
    if (skuMode === 'new') {
      setNewSkuId(`NA-SKU-${inventory.length + cart.length + 202}`);
      setSkuName('');
      setSize('');
      setCategory('');
      setSubCategory('');
      setColor('');
      setShape('');
      setOneTp('');
      setCent('');
    }
  };

  const totalAmount = useMemo(
    () => Number(cart.reduce((s, x) => s + x.amount, 0).toFixed(2)),
    [cart]
  );

  const handleSavePurchase = async () => {
    if (!supplierName.trim() || !purchaseInvoiceNo.trim() || cart.length === 0) {
      setToast('Enter Supplier, Purchase Invoice No, and at least 1 item.');
      return;
    }
    const saved = await savePurchase({
      supplierId,
      supplierName: supplierName.trim(),
      supplierMobile: supplierMobile.trim(),
      supplierAddress: supplierAddress.trim(),
      purchaseInvoiceNo: purchaseInvoiceNo.trim(),
      recPurDate,
      batchNo: batchNo.trim(),
      fridge: fridge.trim(),
      remarks: remarks.trim(),
      batchFridgeRmb: batchFridgeRmbNum,
      batchTotalWeightKg: batchTotalWeightKgNum,
      fridgePerKgRmb: rmbCalc.fridgePerKgRmb,
      purchaseRatePkr: purchaseRatePkrNum,
      items: cart,
      totalAmount,
    });
    setToast(`Purchase #${saved.purchaseInvoiceNo} saved! Inventory stock & Locked Purchase Rate updated.`);
    setCart([]);
    setPurchaseInvoiceNo('');
    setBatchNo('');
    setFridge('');
    setRemarks('');
  };

  const filteredHistory = useMemo(() => {
    return purchases.filter((p) => {
      if (histDate && p.recPurDate !== histDate) return false;
      if (histSupplier && !p.supplierName.toLowerCase().includes(histSupplier.toLowerCase())) return false;
      if (histSku && !p.items.some((i) => i.skuName.toLowerCase().includes(histSku.toLowerCase()) || i.skuId.toLowerCase().includes(histSku.toLowerCase()))) {
        return false;
      }
      return true;
    });
  }, [purchases, histDate, histSupplier, histSku]);

  const exportHistoryRows = (list: Purchase[]) =>
    list.flatMap((p) =>
      p.items.map((it) => [
        p.recPurDate,
        p.purchaseInvoiceNo,
        p.supplierName,
        it.skuId,
        it.skuName,
        it.itemUnit,
        formatQty(it.qtyOrWeight),
        formatMoneyPkr(it.costPrice),
        formatMoneyPkr(it.amount),
        p.batchNo || '-',
        p.fridge || '-',
      ])
    );

  return (
    <div className="space-y-5">
      {toast && (
        <div className="flex items-center justify-between rounded-xl border border-[#FFD700] bg-[#12233F] px-4 py-2.5 text-xs font-bold text-[#F3CE68]">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="underline font-bold text-[#F3CE68]">
            Close
          </button>
        </div>
      )}

      {/* Sub-module Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37] bg-[#12233F] p-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSectionMode('po')}
            className={`min-h-[40px] flex items-center gap-2 rounded-lg border px-4 text-xs font-extrabold ${
              sectionMode === 'po' ? 'abms-gold-btn' : 'abms-btn-secondary'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Purchase Orders (Low Stock &amp; Follow-Up)
            {(lowStockItems.length > 0 || activeFollowUpCount > 0) && (
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                {lowStockItems.length} Low · {activeFollowUpCount} Active
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSectionMode('purchase_entry')}
            className={`min-h-[40px] flex items-center gap-2 rounded-lg border px-4 text-xs font-extrabold ${
              sectionMode === 'purchase_entry' ? 'abms-gold-btn' : 'abms-btn-secondary'
            }`}
          >
            <ShoppingBag className="h-4 w-4" />
            Purchase Entry (Direct Stock In)
          </button>
        </div>
      </div>

      {/* ==================== SECTION A: PURCHASE ORDERS + LOW STOCK + FOLLOW-UP ==================== */}
      {sectionMode === 'po' ? (
        <div className="space-y-5">
          {/* 1. Low Stock Monitor Panel */}
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/30 pb-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0" />
                <div>
                  <h2 className="text-base font-extrabold text-[#F3CE68]">
                    Low Quantity Stock Alert ({lowStockItems.length} Items Low)
                  </h2>
                  <p className="text-[11px] text-[#CBD5E1]">
                    Kam quantity wale items yahan nazar aate hain — 1 click me Purchase Order me shamil karein aur stock receive hone par Inventory update karein.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1]">Low Pcs Alert &le;</label>
                  <input
                    type="number"
                    min={1}
                    value={lowPcsLimit}
                    onChange={(e) => setLowPcsLimit(e.target.value)}
                    className="w-20 min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1]">Low Weight (G) &le;</label>
                  <input
                    type="number"
                    min={1}
                    value={lowWeightLimit}
                    onChange={(e) => setLowWeightLimit(e.target.value)}
                    className="w-24 min-h-[34px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddAllLowStockToDraft}
                  className="min-h-[36px] flex items-center gap-1.5 rounded-lg border px-3.5 text-xs abms-gold-btn"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add All Low Stock to PO
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#F3CE68]">
                  <tr>
                    <th className="p-2.5">SKU ID</th>
                    <th className="p-2.5">Item Name</th>
                    <th className="p-2.5">Category / Size</th>
                    <th className="p-2.5 text-right">Current Stock</th>
                    <th className="p-2.5 text-right">Min Limit</th>
                    <th className="p-2.5 text-right">Suggested Order</th>
                    <th className="p-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 text-[#F8FAFC]">
                  {lowStockItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-5 text-center text-[#94A3B8]">
                        Sabhi Inventory items sufficient quantity me hain.
                      </td>
                    </tr>
                  ) : (
                    lowStockItems.map((entry) => (
                      <tr key={entry.item.id} className="bg-amber-950/20">
                        <td className="p-2.5 font-mono-num font-bold text-[#F3CE68]">{entry.item.skuId}</td>
                        <td className="p-2.5 font-semibold">{entry.item.skuName}</td>
                        <td className="p-2.5 text-[#CBD5E1]">
                          {entry.item.category || '-'} / {entry.item.size || '-'}
                        </td>
                        <td className="p-2.5 text-right font-mono-num font-extrabold text-red-400">
                          {formatQty(entry.currentStock)} {entry.item.itemUnit}
                        </td>
                        <td className="p-2.5 text-right font-mono-num text-[#CBD5E1]">
                          {formatQty(entry.threshold)} {entry.item.itemUnit}
                        </td>
                        <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68]">
                          +{formatQty(entry.suggestedQty)} {entry.item.itemUnit}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => addLowStockItemToDraft(entry)}
                            className="rounded-lg border px-2.5 py-1 text-[11px] abms-gold-btn"
                          >
                            + Add to PO
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. Create / Edit Purchase Order Builder */}
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#F3CE68]">
                {editingPoId ? `Edit Purchase Order #${poNo}` : 'Create Purchase Order (Low Stock + New Items)'}
              </h2>
              {editingPoId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPoId(null);
                    setPoDraftItems([]);
                    setPoNo(`PO-${purchaseOrders.length + 101}`);
                  }}
                  className="rounded-lg px-3 py-1 text-xs abms-btn-secondary"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">PO Number *</label>
                <input
                  value={poNo}
                  onChange={(e) => setPoNo(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num font-bold text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Order Date</label>
                <input
                  type="date"
                  value={poDate}
                  onChange={(e) => setPoDate(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                  Follow-Up Date *
                </label>
                <input
                  type="date"
                  value={poFollowUpDate}
                  onChange={(e) => setPoFollowUpDate(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#FFD700] bg-[#0A1428] px-3 text-xs font-mono-num font-bold text-[#F3CE68]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">PO Status</label>
                <select
                  value={poStatus}
                  onChange={(e) => setPoStatus(e.target.value as PurchaseOrderStatus)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-bold text-[#F8FAFC]"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="ORDERED">ORDERED</option>
                  <option value="FOLLOW_UP">FOLLOW_UP</option>
                  <option value="PARTIAL_RECEIVED">PARTIAL_RECEIVED</option>
                  <option value="RECEIVED">RECEIVED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Select Supplier</label>
                <select
                  value={poSupplierId}
                  onChange={(e) => handleChoosePoSupplier(e.target.value)}
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs text-[#F8FAFC]"
                >
                  <option value="">-- Choose Registered Supplier --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Name *</label>
                <input
                  value={poSupplierName}
                  onChange={(e) => setPoSupplierName(e.target.value)}
                  placeholder="Supplier Name"
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Mobile</label>
                <input
                  value={poSupplierMobile}
                  onChange={(e) => setPoSupplierMobile(e.target.value)}
                  placeholder="+923..."
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs font-mono-num text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Follow-Up Note / Remarks</label>
                <input
                  value={poFollowUpNote}
                  onChange={(e) => setPoFollowUpNote(e.target.value)}
                  placeholder="e.g. Call supplier on Friday for parcel"
                  className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-3 text-xs text-[#F8FAFC]"
                />
              </div>
            </div>

            {/* Easy New Item or Existing SKU Box */}
            <div className="rounded-xl border border-[#D4AF37]/60 bg-[#0A1428] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPoAddMode('new_item')}
                    className={`min-h-[34px] flex items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                      poAddMode === 'new_item' ? 'abms-gold-btn' : 'abms-btn-secondary'
                    }`}
                  >
                    <PackagePlus className="h-3.5 w-3.5" />
                    + Add New Item (Not in Inventory)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoAddMode('existing_sku')}
                    className={`min-h-[34px] flex items-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                      poAddMode === 'existing_sku' ? 'abms-gold-btn' : 'abms-btn-secondary'
                    }`}
                  >
                    + Pick Existing SKU
                  </button>
                </div>
                <span className="text-[11px] text-[#CBD5E1]">
                  Naye items Receive karne par Inventory me khud add ho jayenge
                </span>
              </div>

              {poAddMode === 'new_item' ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 items-end">
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">New Item Name *</label>
                    <input
                      value={poItemName}
                      onChange={(e) => setPoItemName(e.target.value)}
                      placeholder="e.g. Afghan Lapis Ring Cut"
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">New SKU ID</label>
                    <input
                      value={poNewSkuId}
                      onChange={(e) => setPoNewSkuId(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Category</label>
                    <input
                      value={poItemCategory}
                      onChange={(e) => setPoItemCategory(e.target.value)}
                      placeholder="Emerald / Ruby / Stone"
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Size</label>
                      <input
                        value={poItemSize}
                        onChange={(e) => setPoItemSize(e.target.value)}
                        placeholder="6x8mm"
                        className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Color</label>
                      <input
                        value={poItemColor}
                        onChange={(e) => setPoItemColor(e.target.value)}
                        placeholder="Green"
                        className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC]"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Existing SKU</label>
                  <select
                    value={poExistingSkuId}
                    onChange={(e) => {
                      setPoExistingSkuId(e.target.value);
                      const found = inventory.find((x) => x.skuId === e.target.value);
                      if (found) setPoItemEstRate(String(found.costPrice || 0));
                    }}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC]"
                  >
                    <option value="">-- Choose Existing Inventory Item --</option>
                    {inventory.map((sku) => (
                      <option key={sku.id} value={sku.skuId}>
                        {sku.skuId} — {sku.skuName} (Stock:{' '}
                        {formatQty(sku.itemUnit === 'G' ? sku.currentStockWeight : sku.currentStockPieces)}{' '}
                        {sku.itemUnit})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5 items-end">
                {poAddMode === 'new_item' && (
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Unit</label>
                    <select
                      value={poItemUnit}
                      onChange={(e) => setPoItemUnit(e.target.value as ItemUnit)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-bold text-[#F8FAFC]"
                    >
                      <option value="Pcs">Pcs</option>
                      <option value="G">G</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Order Quantity *</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={poItemOrderQty}
                    onChange={(e) => setPoItemOrderQty(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Est. Rate (PKR)</label>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={poItemEstRate}
                    onChange={(e) => setPoItemEstRate(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1] mb-1">Item Note</label>
                  <input
                    value={poItemNote}
                    onChange={(e) => setPoItemNote(e.target.value)}
                    placeholder="Quality / demand note"
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomOrExistingItemToPo}
                  className="min-h-[38px] flex items-center justify-center gap-1.5 rounded-lg border px-4 text-xs abms-gold-btn"
                >
                  <Plus className="h-4 w-4" /> Add Item to PO
                </button>
              </div>
            </div>

            {/* Draft PO Table */}
            {poDraftItems.length > 0 && (
              <div className="space-y-3">
                <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#F3CE68]">
                      <tr>
                        <th className="p-2.5">SKU / Tag</th>
                        <th className="p-2.5">Item Name</th>
                        <th className="p-2.5 text-right">In Hand</th>
                        <th className="p-2.5 text-right">Order Qty</th>
                        <th className="p-2.5 text-right">Est. Rate (PKR)</th>
                        <th className="p-2.5 text-right">Amount (PKR)</th>
                        <th className="p-2.5">Note</th>
                        <th className="p-2.5 text-center">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D4AF37]/20 text-[#F8FAFC]">
                      {poDraftItems.map((it) => (
                        <tr key={it.id}>
                          <td className="p-2.5 font-mono-num">
                            <div>{it.skuId}</div>
                            {it.isNewItem && (
                              <span className="inline-block rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                NEW ITEM
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 font-semibold">
                            {it.skuName}
                            {(it.size && it.size !== '-') || (it.color && it.color !== '-') ? (
                              <div className="text-[10px] text-[#94A3B8]">
                                {it.category} {it.size !== '-' ? `· ${it.size}` : ''} {it.color !== '-' ? `· ${it.color}` : ''}
                              </div>
                            ) : null}
                          </td>
                          <td className="p-2.5 text-right font-mono-num text-[#CBD5E1]">
                            {it.isNewItem ? '0 (New)' : `${formatQty(it.currentStock)} ${it.itemUnit}`}
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={it.orderQty}
                              onChange={(e) => {
                                const q = Math.max(0, Number(e.target.value) || 0);
                                setPoDraftItems((prev) =>
                                  prev.map((row) =>
                                    row.id === it.id
                                      ? {
                                          ...row,
                                          orderQty: q,
                                          amountPkr: Number((q * row.estimatedRatePkr).toFixed(2)),
                                        }
                                      : row
                                  )
                                );
                              }}
                              className="w-20 rounded border border-[#D4AF37]/60 bg-[#12233F] px-2 py-1 text-right font-mono-num text-xs text-[#F8FAFC]"
                            />
                          </td>
                          <td className="p-2.5 text-right">
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={it.estimatedRatePkr}
                              onChange={(e) => {
                                const r = Math.max(0, Number(e.target.value) || 0);
                                setPoDraftItems((prev) =>
                                  prev.map((row) =>
                                    row.id === it.id
                                      ? {
                                          ...row,
                                          estimatedRatePkr: r,
                                          amountPkr: Number((row.orderQty * r).toFixed(2)),
                                        }
                                      : row
                                  )
                                );
                              }}
                              className="w-24 rounded border border-[#D4AF37]/60 bg-[#12233F] px-2 py-1 text-right font-mono-num text-xs text-[#F8FAFC]"
                            />
                          </td>
                          <td className="p-2.5 text-right font-mono-num font-bold text-[#F3CE68]">
                            {formatMoneyPkr(it.orderQty * it.estimatedRatePkr)}
                          </td>
                          <td className="p-2.5 text-[#CBD5E1]">{it.note || '-'}</td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setPoDraftItems((prev) => prev.filter((x) => x.id !== it.id))
                              }
                              className="rounded-lg p-1.5 abms-btn-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-extrabold text-[#F3CE68]">
                    Estimated PO Total: <span className="font-mono-num">PKR {formatMoneyPkr(poDraftTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSavePurchaseOrder()}
                    className="min-h-[42px] flex items-center gap-2 rounded-xl border px-5 text-xs abms-gold-btn"
                  >
                    <Save className="h-4 w-4" />
                    {editingPoId ? 'Update Purchase Order' : 'Save Purchase Order & Set Follow-Up'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 3. Purchase Order Follow-Up Board */}
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#F3CE68]">
                Purchase Order Follow-Up Board ({filteredPOs.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['active', 'Active Follow-Ups'],
                    ['all', 'All POs'],
                    ['received', 'Received / Closed'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPoFilterTab(k)}
                    className={`min-h-[34px] rounded-lg border px-3 text-xs font-bold ${
                      poFilterTab === k ? 'abms-gold-btn' : 'abms-btn-secondary'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#F3CE68]">
                  <tr>
                    <th className="p-2.5 whitespace-nowrap">PO #</th>
                    <th className="p-2.5 whitespace-nowrap">Date</th>
                    <th className="p-2.5 whitespace-nowrap">Follow-Up Date</th>
                    <th className="p-2.5 whitespace-nowrap">Supplier</th>
                    <th className="p-2.5">Items Ordered (New / Low Stock)</th>
                    <th className="p-2.5 text-right whitespace-nowrap">Est. Total</th>
                    <th className="p-2.5 whitespace-nowrap">Urgency / Status</th>
                    <th className="p-2.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20">
                  {filteredPOs.length === 0 ? (
                    <tr className="bg-[#0A1428]">
                      <td colSpan={8} className="p-6 text-center text-[#94A3B8]">
                        Is filter me koi Purchase Order maujood nahi hai.
                      </td>
                    </tr>
                  ) : (
                    filteredPOs.map((po) => {
                      const urg = getPoUrgency(po.followUpDate, po.status);
                      const newItemsCount = po.items.filter((i) => i.isNewItem).length;
                      return (
                        <tr key={po.id} className={urg.rowClass}>
                          <td className="p-2.5 font-mono-num font-bold whitespace-nowrap">#{po.poNo}</td>
                          <td className="p-2.5 font-mono-num whitespace-nowrap">{po.date}</td>
                          <td className="p-2.5 font-mono-num font-bold whitespace-nowrap">
                            {po.followUpDate}
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold">{po.supplierName}</div>
                            {po.supplierMobile && (
                              <div className="text-[10px] opacity-80 font-mono-num">
                                {po.supplierMobile}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5">
                            <div className="font-semibold">
                              {po.items
                                .map(
                                  (i) =>
                                    `${i.skuName} (${formatQty(i.receivedQty)}/${formatQty(i.orderQty)} ${i.itemUnit})`
                                )
                                .join(', ')}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] opacity-90">
                              {newItemsCount > 0 && (
                                <span className="rounded bg-emerald-600 px-1.5 py-0.5 font-bold text-white">
                                  {newItemsCount} New Item
                                </span>
                              )}
                              {po.followUpNote && <span>Note: {po.followUpNote}</span>}
                            </div>
                          </td>
                          <td className="p-2.5 text-right font-mono-num font-bold whitespace-nowrap">
                            PKR {formatMoneyPkr(po.totalEstimatedAmount)}
                          </td>
                          <td className="p-2.5 whitespace-nowrap space-y-1">
                            <span className={`inline-block rounded px-2 py-0.5 text-[10px] ${urg.badgeClass}`}>
                              {urg.badgeLabel}
                            </span>
                            <div>
                              <select
                                value={po.status}
                                onChange={(e) =>
                                  void updatePurchaseOrderStatus(po.id, {
                                    status: e.target.value as PurchaseOrderStatus,
                                  })
                                }
                                className="rounded border border-[#D4AF37]/50 bg-[#0A1428] px-1.5 py-0.5 text-[10px] text-[#F8FAFC]"
                              >
                                <option value="DRAFT">DRAFT</option>
                                <option value="ORDERED">ORDERED</option>
                                <option value="FOLLOW_UP">FOLLOW_UP</option>
                                <option value="PARTIAL_RECEIVED">PARTIAL_RECEIVED</option>
                                <option value="RECEIVED">RECEIVED</option>
                                <option value="CANCELLED">CANCELLED</option>
                              </select>
                            </div>
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              {po.supplierMobile && (
                                <a
                                  href={`tel:${po.supplierMobile}`}
                                  title="Call Supplier"
                                  className="rounded p-1.5 abms-btn-secondary"
                                >
                                  <Phone className="h-3.5 w-3.5 text-[#F3CE68]" />
                                </a>
                              )}
                              <button
                                type="button"
                                title="Share PO on WhatsApp (8K JPEG)"
                                onClick={() => void handleSharePoWhatsApp(po)}
                                className="rounded p-1.5 abms-btn-whatsapp"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="PDF"
                                onClick={() =>
                                  void exportReportTablePdf({
                                    title: `Purchase Order #${po.poNo} — ${po.supplierName}`,
                                    subtitle: `Date: ${po.date} | Follow-Up: ${po.followUpDate} | Status: ${po.status}`,
                                    headers: ['SKU', 'Item Name', 'Tag', 'Unit', 'Order Qty', 'Est Rate', 'Amount'],
                                    rows: po.items.map((it) => [
                                      it.skuId,
                                      it.skuName,
                                      it.isNewItem ? 'NEW ITEM' : 'RESTOCK',
                                      it.itemUnit,
                                      formatQty(it.orderQty),
                                      formatMoneyPkr(it.estimatedRatePkr),
                                      formatMoneyPkr(it.amountPkr),
                                    ]),
                                    filename: `ABMS_PO_${po.poNo}`,
                                  })
                                }
                                className="rounded p-1.5 abms-btn-secondary"
                              >
                                <FileText className="h-3.5 w-3.5 text-[#F3CE68]" />
                              </button>
                              <button
                                type="button"
                                title="Print PO"
                                onClick={() =>
                                  printReportHtml({
                                    title: `Purchase Order #${po.poNo} — ${po.supplierName}`,
                                    subtitle: `Date: ${po.date} | Follow-Up: ${po.followUpDate} | Status: ${po.status}`,
                                    headers: ['SKU', 'Item Name', 'Tag', 'Unit', 'Order Qty', 'Est Rate', 'Amount'],
                                    rows: po.items.map((it) => [
                                      it.skuId,
                                      it.skuName,
                                      it.isNewItem ? 'NEW ITEM' : 'RESTOCK',
                                      it.itemUnit,
                                      formatQty(it.orderQty),
                                      formatMoneyPkr(it.estimatedRatePkr),
                                      formatMoneyPkr(it.amountPkr),
                                    ]),
                                  })
                                }
                                className="rounded p-1.5 abms-btn-secondary"
                              >
                                <Printer className="h-3.5 w-3.5 text-[#F3CE68]" />
                              </button>
                              {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReceiveModal(po)}
                                  className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-700 text-white hover:bg-emerald-600 flex items-center gap-1"
                                >
                                  <PackageCheck className="h-3.5 w-3.5" /> Receive Stock
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleLoadPoForEdit(po)}
                                className="rounded px-2 py-1 text-[10px] font-bold abms-btn-secondary"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setPoConfirmDeleteId(po.id)}
                                className="rounded p-1.5 abms-btn-danger"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== SECTION B: EXISTING PURCHASE ENTRY & HISTORY ==================== */
        <>
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4">
            <h2 className="text-lg font-extrabold text-[#F3CE68]">5. Purchase Entry Panel</h2>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Name (Searchable)</label>
                <div className="flex gap-2">
                  <input
                    value={supSearch}
                    onChange={(e) => setSupSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-1/3 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                  />
                  <select
                    value={supplierId}
                    onChange={(e) => handleChooseSupplier(e.target.value)}
                    className="flex-1 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  >
                    <option value="">-- Select Supplier --</option>
                    {filteredSuppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Mobile</label>
                <input
                  value={supplierMobile}
                  onChange={(e) => setSupplierMobile(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Supplier Address</label>
                <input
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Purchase Invoice No *</label>
                <input
                  value={purchaseInvoiceNo}
                  onChange={(e) => setPurchaseInvoiceNo(e.target.value)}
                  placeholder="PINV-101"
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Rec/Pur Date (Saves in Inventory)</label>
                <input
                  type="date"
                  value={recPurDate}
                  onChange={(e) => setRecPurDate(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch # / Fridge</label>
                <div className="flex gap-2">
                  <input
                    value={batchNo}
                    onChange={(e) => setBatchNo(e.target.value)}
                    placeholder="Batch #"
                    className="w-1/2 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                  />
                  <input
                    value={fridge}
                    onChange={(e) => setFridge(e.target.value)}
                    placeholder="Fridge"
                    className="w-1/2 min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Fridge (RMB)</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={batchFridgeRmb}
                  onChange={(e) => setBatchFridgeRmb(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Batch Total Weight (kg)</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={batchTotalWeightKg}
                  onChange={(e) => setBatchTotalWeightKg(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                  Purchase Rate (PKR — Locks on Save)
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={purchaseRatePkr}
                  onChange={(e) => setPurchaseRatePkr(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-[#FFD700] bg-[#12233F] px-3 text-xs font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">REMARKS</label>
                <input
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Shipment / Purchase Remarks..."
                  className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
              </div>
            </div>

            {/* Item Entry Box */}
            <div className="rounded-xl border border-[#D4AF37] bg-[#0A1428] p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSkuMode('existing')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs border ${
                    skuMode === 'existing' ? 'abms-gold-btn' : 'abms-btn-secondary'
                  }`}
                >
                  Select Existing SKU
                </button>
                <button
                  type="button"
                  onClick={() => setSkuMode('new')}
                  className={`min-h-[36px] rounded-lg px-3 text-xs border ${
                    skuMode === 'new' ? 'abms-gold-btn' : 'abms-btn-secondary'
                  }`}
                >
                  Create NEW SKU
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                {skuMode === 'existing' ? (
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">Existing SKU</label>
                    <select
                      value={selectedExistingSkuId}
                      onChange={(e) => handleChooseExistingSku(e.target.value)}
                      className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                    >
                      <option value="">-- Choose SKU --</option>
                      {inventory.map((sku) => (
                        <option key={sku.id} value={sku.skuId}>
                          {sku.skuId} — {sku.skuName} ({sku.itemUnit})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">SKU ID</label>
                      <input
                        value={newSkuId}
                        onChange={(e) => setNewSkuId(e.target.value)}
                        className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">New SKU Name *</label>
                      <input
                        value={skuName}
                        onChange={(e) => setSkuName(e.target.value)}
                        placeholder="Item Name"
                        className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                      />
                    </div>
                  </>
                )}

                <input
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  placeholder="Size"
                  className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <input
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  placeholder="Sub-category"
                  className="min-h-[40px] self-end rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="Color"
                  className="min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <input
                  value={shape}
                  onChange={(e) => setShape(e.target.value)}
                  placeholder="Shape"
                  className="min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
                />
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1]">1TP</label>
                  <input
                    type="number"
                    step="any"
                    value={oneTp}
                    onChange={(e) => setOneTp(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Unit (Pcs/G)</label>
                  <select
                    value={itemUnit}
                    onChange={(e) => setItemUnit(e.target.value as ItemUnit)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  >
                    <option value="Pcs">Pcs</option>
                    <option value="G">G</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#CBD5E1]">Cent</label>
                  <input
                    type="number"
                    step="any"
                    value={cent}
                    onChange={(e) => setCent(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 text-xs font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
              </div>

              {/* Section 1A RMB Costing per Purchase Line */}
              <div className="rounded-lg border border-[#D4AF37]/50 bg-[#12233F] p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 items-end">
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Amount (RMB)</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={itemAmountRmb}
                      onChange={(e) => setItemAmountRmb(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1]">Item Weight (kg)</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={itemWeightKg}
                      onChange={(e) => setItemWeightKg(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1]">Profit %</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={profitPercent}
                      onChange={(e) => setProfitPercent(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#CBD5E1]">G %</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={gPercent}
                      onChange={(e) => setGPercent(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-mono-num text-[#F8FAFC]"
                    />
                  </div>
                  <div className="text-[11px] font-mono-num text-[#F3CE68]">
                    <div>Fridge: {rmbCalc.fridgeForItemRmb.toFixed(3)} RMB</div>
                    <div>Total: {rmbCalc.totalCostRmb.toFixed(3)} RMB</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                    Purchase {itemUnit === 'G' ? 'Weight (G)' : 'Pieces (Pcs)'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={qtyOrWeight}
                    onChange={(e) => setQtyOrWeight(e.target.value)}
                    className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                    Unit Cost (PKR)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={
                      itemAmountRmbNum > 0
                        ? qtyOrWeightNum > 0
                          ? String(Number((rmbCalc.purchaseCostPkr / qtyOrWeightNum).toFixed(2)))
                          : ''
                        : costPrice
                    }
                    onChange={(e) => setCostPrice(e.target.value)}
                    readOnly={itemAmountRmbNum > 0}
                    className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#CBD5E1] mb-1">
                    Purchase Total (Locked Rate {formatQty(purchaseRatePkrNum)})
                  </label>
                  <input
                    readOnly
                    value={
                      (itemAmountRmbNum > 0 ? rmbCalc.purchaseCostPkr : qtyOrWeightNum * costPriceNum) > 0
                        ? `PKR ${formatMoneyPkr(
                            itemAmountRmbNum > 0 ? rmbCalc.purchaseCostPkr : qtyOrWeightNum * costPriceNum
                          )}`
                        : ''
                    }
                    className="w-full min-h-[42px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-sm font-mono-num font-bold text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddToPurchase}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border text-xs abms-gold-btn"
                >
                  <Plus className="h-4 w-4" />
                  Add To Purchase
                </button>
              </div>
            </div>

            {/* Purchase Cart */}
            {cart.length > 0 && (
              <div className="space-y-3">
                <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#CBD5E1]">
                      <tr>
                        <th className="p-2.5">SKU</th>
                        <th className="p-2.5">Item Name</th>
                        <th className="p-2.5 text-center">Unit</th>
                        <th className="p-2.5 text-right">Qty / Weight</th>
                        <th className="p-2.5 text-right">Cost Price</th>
                        <th className="p-2.5 text-right">Amount</th>
                        <th className="p-2.5 text-center">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                      {cart.map((c) => (
                        <tr key={c.id}>
                          <td className="p-2.5 font-mono-num text-[#F8FAFC]">{c.skuId}</td>
                          <td className="p-2.5 text-[#F8FAFC]">{c.skuName}</td>
                          <td className="p-2.5 text-center text-[#F8FAFC]">{c.itemUnit}</td>
                          <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatQty(c.qtyOrWeight)}</td>
                          <td className="p-2.5 text-right font-mono-num text-[#F8FAFC]">{formatMoneyPkr(c.costPrice)}</td>
                          <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                            {formatMoneyPkr(c.amount)}
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((x) => x.id !== c.id))}
                              className="rounded-lg p-1.5 abms-btn-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5 inline" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-extrabold text-[#F3CE68]">
                    Total Purchase Amount: <span className="font-mono-num">PKR {formatMoneyPkr(totalAmount)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSavePurchase()}
                    className="min-h-[44px] flex items-center gap-2 rounded-xl border px-6 text-xs abms-gold-btn"
                  >
                    <Save className="h-4 w-4" />
                    Save Purchase & Update Inventory
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Purchase History */}
          <div className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#F3CE68]">Purchase History (By Date / Supplier / SKU)</h3>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void exportReportTablePdf({
                      title: 'Purchase History Report',
                      headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                      rows: exportHistoryRows(filteredHistory),
                      filename: `ABMS_Purchases_${todayIsoDate()}`,
                      landscape: true,
                    })
                  }
                  className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
                >
                  <FileText className="h-3.5 w-3.5 text-[#F3CE68]" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportReportTableExcel({
                      title: 'Purchase History Report',
                      headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                      rows: exportHistoryRows(filteredHistory),
                      filename: `ABMS_Purchases_${todayIsoDate()}`,
                    })
                  }
                  className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#F3CE68]" /> Excel
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printReportHtml({
                      title: 'Purchase History Report',
                      headers: ['Date', 'Inv #', 'Supplier', 'SKU ID', 'SKU Name', 'Unit', 'Qty/Wt', 'Cost', 'Amount', 'Batch', 'Fridge'],
                      rows: exportHistoryRows(filteredHistory),
                    })
                  }
                  className="min-h-[36px] flex items-center gap-1 rounded-lg px-3 text-xs abms-btn-secondary"
                >
                  <Printer className="h-3.5 w-3.5 text-[#F3CE68]" /> Print
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="date"
                value={histDate}
                onChange={(e) => setHistDate(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] focus:border-[#F3CE68] focus:outline-none"
              />
              <input
                value={histSupplier}
                onChange={(e) => setHistSupplier(e.target.value)}
                placeholder="Filter by Supplier..."
                className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
              <input
                value={histSku}
                onChange={(e) => setHistSku(e.target.value)}
                placeholder="Filter by SKU..."
                className="min-h-[38px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
              />
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#D4AF37] bg-[#0A1428]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#CBD5E1]">
                  <tr>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Pur Inv #</th>
                    <th className="p-2.5">Supplier</th>
                    <th className="p-2.5">Items</th>
                    <th className="p-2.5">Batch / Fridge</th>
                    <th className="p-2.5 text-right">Total Amount</th>
                    <th className="p-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center font-semibold text-[#CBD5E1]">
                        No purchase entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((p) => (
                      <tr key={p.id}>
                        <td className="p-2.5 font-mono-num text-[#F8FAFC]">{p.recPurDate}</td>
                        <td className="p-2.5 font-mono-num font-bold text-[#F8FAFC]">{p.purchaseInvoiceNo}</td>
                        <td className="p-2.5 font-semibold text-[#F8FAFC]">{p.supplierName}</td>
                        <td className="p-2.5 text-[#F8FAFC]">
                          {p.items.map((it) => `${it.skuName} (${formatQty(it.qtyOrWeight)} ${it.itemUnit})`).join(', ')}
                        </td>
                        <td className="p-2.5 text-[#F8FAFC]">
                          {p.batchNo || '-'} / {p.fridge || '-'}
                        </td>
                        <td className="p-2.5 text-right font-mono-num font-bold text-[#F8FAFC]">
                          PKR {formatMoneyPkr(p.totalAmount)}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="rounded-lg px-2.5 py-1 text-[11px] abms-btn-danger"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Receive Stock Modal -> Updates Existing Inventory & Creates New SKUs */}
      {receivingPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/90 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-[#D4AF37] bg-[#12233F] p-5 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/30 pb-2.5">
              <div>
                <h3 className="text-base font-extrabold text-[#F3CE68]">
                  Receive Stock from PO #{receivingPo.poNo}
                </h3>
                <p className="text-xs text-[#CBD5E1]">
                  Supplier: {receivingPo.supplierName} · Jo quantity receive karein woh seedha Inventory me update ho jayegi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="text-[#CBD5E1]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#D4AF37]/40 bg-[#0A1428]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] border-b border-[#D4AF37] text-[#F3CE68]">
                  <tr>
                    <th className="p-2.5">Item</th>
                    <th className="p-2.5 text-right">Ordered</th>
                    <th className="p-2.5 text-right">Already Received</th>
                    <th className="p-2.5 text-right">Receiving Now</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 text-[#F8FAFC]">
                  {receivingPo.items.map((it) => (
                    <tr key={it.id}>
                      <td className="p-2.5">
                        <div className="font-bold">
                          {it.skuName}{' '}
                          {it.isNewItem && (
                            <span className="ml-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              NEW SKU
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#94A3B8] font-mono-num">{it.skuId}</div>
                      </td>
                      <td className="p-2.5 text-right font-mono-num">
                        {formatQty(it.orderQty)} {it.itemUnit}
                      </td>
                      <td className="p-2.5 text-right font-mono-num text-[#CBD5E1]">
                        {formatQty(it.receivedQty)} {it.itemUnit}
                      </td>
                      <td className="p-2.5 text-right">
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={receiveQtyMap[it.id] ?? '0'}
                          onChange={(e) =>
                            setReceiveQtyMap((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          className="w-24 rounded-lg border border-[#D4AF37] bg-[#12233F] px-2.5 py-1 text-right font-mono-num text-xs text-[#F8FAFC]"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceivingPo(null)}
                className="min-h-[38px] rounded-lg px-4 text-xs abms-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReceiveStock()}
                className="min-h-[38px] flex items-center gap-1.5 rounded-lg border px-5 text-xs abms-gold-btn"
              >
                <CheckCircle2 className="h-4 w-4" />
                Update Inventory &amp; Mark Received
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteId)}
        title="Delete Purchase Record?"
        message="Confirm deletion of this purchase entry from Purchase History?"
        confirmLabel="Delete Purchase"
        onConfirm={async () => {
          if (confirmDeleteId) await deletePurchase(confirmDeleteId);
          setConfirmDeleteId(null);
        }}
        onCancel={() => setConfirmDeleteId(null)}
      />

      <ConfirmModal
        open={Boolean(poConfirmDeleteId)}
        title="Delete Purchase Order?"
        message="Confirm deletion of this Purchase Order?"
        confirmLabel="Delete PO"
        onConfirm={async () => {
          if (poConfirmDeleteId) await deletePurchaseOrder(poConfirmDeleteId);
          setPoConfirmDeleteId(null);
        }}
        onCancel={() => setPoConfirmDeleteId(null)}
      />

      <WhatsAppShareModal
        prepared={waModalPrepared}
        onClose={() => setWaModalPrepared(null)}
        onSharedSuccess={(msg) => setToast(msg)}
      />
    </div>
  );
};
