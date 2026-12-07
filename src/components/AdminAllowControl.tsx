import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, ToggleLeft, ToggleRight, Users } from 'lucide-react';
import { useAbms } from '../context/AbmsContext';
import { SensitiveScreenKey } from '../types/abms';

interface AdminAllowBarProps {
  screenKey: SensitiveScreenKey;
  screenLabel: string;
  compact?: boolean;
}

export const AdminAllowBanner: React.FC<AdminAllowBarProps> = ({
  screenKey,
  screenLabel,
  compact = false,
}) => {
  const { subscriptionAccess, getScreenAccessUsersList, setUserScreenPermission } = useAbms();
  const usersList = getScreenAccessUsersList();
  const [selectedUserKey, setSelectedUserKey] = useState<string>('');

  useEffect(() => {
    if (usersList.length === 0) {
      setSelectedUserKey('');
      return;
    }
    if (!selectedUserKey || !usersList.some((u) => u.key === selectedUserKey)) {
      setSelectedUserKey(usersList[0].key);
    }
  }, [usersList, selectedUserKey]);

  if (!subscriptionAccess.isSuperAdmin) return null;

  const selectedUser = usersList.find((u) => u.key === selectedUserKey) || usersList[0] || null;
  const isAllowed = selectedUser ? Boolean(selectedUser.permissions?.[screenKey]) : false;
  const allowedCount = usersList.filter((u) => Boolean(u.permissions?.[screenKey])).length;

  return (
    <div
      className={`rounded-xl border border-[#D4AF37]/70 bg-[#12233F] ${
        compact ? 'p-2.5' : 'p-3.5'
      } flex flex-wrap items-center justify-between gap-2.5`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <ShieldCheck className="h-4 w-4 text-[#F3CE68] shrink-0" />
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-[#F3CE68] truncate">
            Admin Allow — {screenLabel}
          </div>
          <div className="text-[10px] text-[#CBD5E1]">
            Per-User Access Control ({allowedCount}/{usersList.length} Users Allowed)
          </div>
        </div>
      </div>

      {usersList.length === 0 ? (
        <span className="text-[11px] text-[#CBD5E1] flex items-center gap-1">
          <Users className="h-3.5 w-3.5 text-[#F3CE68]" /> No other users or staff codes yet
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedUser?.key || ''}
            onChange={(e) => setSelectedUserKey(e.target.value)}
            aria-label={`Select user for ${screenLabel} access`}
            className="min-h-[34px] max-w-[220px] rounded-lg border border-[#D4AF37] bg-[#0A1428] px-2.5 text-xs font-bold text-[#F8FAFC]"
          >
            {usersList.map((u) => (
              <option key={u.key} value={u.key}>
                {u.label} {u.permissions?.[screenKey] ? '✓ ON' : '✗ OFF'}
              </option>
            ))}
          </select>

          {selectedUser && (
            <button
              type="button"
              onClick={() => void setUserScreenPermission(selectedUser.key, screenKey, !isAllowed)}
              className={`min-h-[34px] flex items-center gap-1.5 rounded-lg border px-3 text-xs font-extrabold transition-colors ${
                isAllowed
                  ? 'border-emerald-400 bg-emerald-700 text-white hover:bg-emerald-600'
                  : 'border-red-400/70 bg-[#0A1428] text-red-200 hover:bg-[#162B4D]'
              }`}
            >
              {isAllowed ? (
                <>
                  <ToggleRight className="h-4 w-4" /> Admin Allow - Show to User: ON
                </>
              ) : (
                <>
                  <ToggleLeft className="h-4 w-4" /> Admin Allow - Show to User: OFF
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

interface AdminAllowGateProps {
  screenKey: SensitiveScreenKey;
  screenLabel: string;
  compact?: boolean;
  children: React.ReactNode;
}

export const AdminAllowGate: React.FC<AdminAllowGateProps> = ({
  screenKey,
  screenLabel,
  compact = false,
  children,
}) => {
  const { hasScreenAccess, subscriptionAccess } = useAbms();
  const allowed = hasScreenAccess(screenKey);

  if (!allowed) {
    return (
      <div
        className={`rounded-2xl border border-[#D4AF37]/80 bg-[#12233F] ${
          compact ? 'p-5' : 'mx-auto max-w-lg p-8 mt-6'
        } text-center space-y-2.5`}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#D4AF37] bg-[#0A1428] text-[#F3CE68]">
          <Lock className="h-6 w-6" />
        </div>
        <h3 className="text-base sm:text-lg font-extrabold text-[#F3CE68]">
          This is Private - Admin ne Allow nahi kiya
        </h3>
        <p className="text-xs text-[#CBD5E1]">
          {screenLabel} dekhne ke liye Owner (<span className="font-mono-num">ahmer.iqbal.khan@gmail.com</span>) se Admin Allow ON karwayein.
        </p>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      {subscriptionAccess.isSuperAdmin && (
        <AdminAllowBanner screenKey={screenKey} screenLabel={screenLabel} compact={compact} />
      )}
      {children}
    </div>
  );
};
