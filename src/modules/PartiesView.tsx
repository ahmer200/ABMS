import React, { useState } from 'react';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { ConfirmModal } from '../components/AbmsBranding';
import { useAbms } from '../context/AbmsContext';
import { Customer, Supplier } from '../types/abms';

export const PartiesView: React.FC = () => {
  const { activeShopDataset, saveCustomer, deleteCustomer, saveSupplier, deleteSupplier } = useAbms();
  const customers = activeShopDataset?.customers || [];
  const suppliers = activeShopDataset?.suppliers || [];

  const [tab, setTab] = useState<'customers' | 'suppliers'>('customers');

  // Customer form
  const [editingCustId, setEditingCustId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cMobile, setCMobile] = useState('+92');
  const [cAddress, setCAddress] = useState('');
  const [cCity, setCCity] = useState('');

  // Supplier form
  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [sName, setSName] = useState('');
  const [sMobile, setSMobile] = useState('+92');
  const [sAddress, setSAddress] = useState('');

  const [confirmTarget, setConfirmTarget] = useState<{ type: 'cust' | 'sup'; id: string; name: string } | null>(null);

  const handleSaveCust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cMobile.trim()) return;
    await saveCustomer({
      ...(editingCustId ? { id: editingCustId } : {}),
      name: cName.trim(),
      mobile: cMobile.trim(),
      address: cAddress.trim(),
      city: cCity.trim(),
    });
    setEditingCustId(null);
    setCName('');
    setCMobile('+92');
    setCAddress('');
    setCCity('');
  };

  const handleEditCust = (c: Customer) => {
    setEditingCustId(c.id);
    setCName(c.name);
    setCMobile(c.mobile);
    setCAddress(c.address);
    setCCity(c.city);
  };

  const handleSaveSup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim() || !sMobile.trim()) return;
    await saveSupplier({
      ...(editingSupId ? { id: editingSupId } : {}),
      name: sName.trim(),
      mobile: sMobile.trim(),
      address: sAddress.trim(),
    });
    setEditingSupId(null);
    setSName('');
    setSMobile('+92');
    setSAddress('');
  };

  const handleEditSup = (s: Supplier) => {
    setEditingSupId(s.id);
    setSName(s.name);
    setSMobile(s.mobile);
    setSAddress(s.address);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4AF37] bg-[#12233F] p-4">
        <h2 className="text-lg font-extrabold text-[#F3CE68]">6. Customer + Supplier Master</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`min-h-[40px] rounded-xl px-4 text-xs border ${
              tab === 'customers' ? 'abms-gold-btn' : 'abms-btn-secondary'
            }`}
          >
            Customer Master ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`min-h-[40px] rounded-xl px-4 text-xs border ${
              tab === 'suppliers' ? 'abms-gold-btn' : 'abms-btn-secondary'
            }`}
          >
            Supplier Master ({suppliers.length})
          </button>
        </div>
      </div>

      {tab === 'customers' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form
            onSubmit={handleSaveCust}
            className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3 h-fit"
          >
            <h3 className="text-sm font-extrabold text-[#F3CE68]">
              {editingCustId ? 'Edit Customer' : 'Add Customer'}
            </h3>
            <input
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Customer Name *"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              required
              value={cMobile}
              onChange={(e) => setCMobile(e.target.value)}
              placeholder="Mobile (+92...) *"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={cAddress}
              onChange={(e) => setCAddress(e.target.value)}
              placeholder="Address"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={cCity}
              onChange={(e) => setCCity(e.target.value)}
              placeholder="City"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl border text-xs abms-gold-btn"
              >
                <Plus className="h-4 w-4" />
                {editingCustId ? 'Update Customer' : 'Add Customer'}
              </button>
              {editingCustId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustId(null);
                    setCName('');
                    setCMobile('+92');
                    setCAddress('');
                    setCCity('');
                  }}
                  className="min-h-[42px] rounded-xl px-3 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] text-[#CBD5E1] border-b border-[#D4AF37]">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Mobile</th>
                    <th className="p-3">Address</th>
                    <th className="p-3">City</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {customers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#12233F]/70">
                      <td className="p-3 font-bold text-[#F8FAFC]">{c.name}</td>
                      <td className="p-3 font-mono-num text-[#F8FAFC]">{c.mobile}</td>
                      <td className="p-3 text-[#F8FAFC]">{c.address || '-'}</td>
                      <td className="p-3 text-[#F8FAFC]">{c.city || '-'}</td>
                      <td className="p-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditCust(c)}
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ type: 'cust', id: c.id, name: c.name })}
                            className="rounded-lg p-1.5 abms-btn-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form
            onSubmit={handleSaveSup}
            className="rounded-xl border border-[#D4AF37] bg-[#12233F] p-4 space-y-3 h-fit"
          >
            <h3 className="text-sm font-extrabold text-[#F3CE68]">
              {editingSupId ? 'Edit Supplier' : 'Add Supplier'}
            </h3>
            <input
              required
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              placeholder="Supplier Name *"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              required
              value={sMobile}
              onChange={(e) => setSMobile(e.target.value)}
              placeholder="Mobile (+92...) *"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs font-mono-num text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <input
              value={sAddress}
              onChange={(e) => setSAddress(e.target.value)}
              placeholder="Address"
              className="w-full min-h-[40px] rounded-lg border border-[#D4AF37] bg-[#12233F] px-3 text-xs text-[#F8FAFC] placeholder:text-[#94A3B8] focus:border-[#F3CE68] focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 min-h-[42px] flex items-center justify-center gap-1.5 rounded-xl border text-xs abms-gold-btn"
              >
                <Plus className="h-4 w-4" />
                {editingSupId ? 'Update Supplier' : 'Add Supplier'}
              </button>
              {editingSupId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSupId(null);
                    setSName('');
                    setSMobile('+92');
                    setSAddress('');
                  }}
                  className="min-h-[42px] rounded-xl px-3 text-xs abms-btn-secondary"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-[#D4AF37] bg-[#12233F] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#12233F] text-[#CBD5E1] border-b border-[#D4AF37]">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Mobile</th>
                    <th className="p-3">Address</th>
                    <th className="p-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D4AF37]/20 bg-[#0A1428] text-[#F8FAFC]">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-[#12233F]/70">
                      <td className="p-3 font-bold text-[#F8FAFC]">{s.name}</td>
                      <td className="p-3 font-mono-num text-[#F8FAFC]">{s.mobile}</td>
                      <td className="p-3 text-[#F8FAFC]">{s.address || '-'}</td>
                      <td className="p-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditSup(s)}
                            className="rounded-lg p-1.5 abms-btn-secondary text-[#F3CE68]"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ type: 'sup', id: s.id, name: s.name })}
                            className="rounded-lg p-1.5 abms-btn-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title="Confirm Delete?"
        message={`Delete "${confirmTarget?.name}" permanently?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (confirmTarget?.type === 'cust') await deleteCustomer(confirmTarget.id);
          if (confirmTarget?.type === 'sup') await deleteSupplier(confirmTarget.id);
          setConfirmTarget(null);
        }}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
};
