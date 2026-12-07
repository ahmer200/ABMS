import React from 'react';
import { APP_FULL_NAME, APP_SHORT_NAME, DEVELOPER_CREDIT, LOGO_ASSET_PATH } from '../types/abms';

export const AbmsLogo: React.FC<{ size?: number; className?: string }> = ({ size = 44, className = '' }) => {
  return (
    <img
      src={LOGO_ASSET_PATH}
      alt={`${APP_SHORT_NAME} - ${APP_FULL_NAME}`}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className={`rounded-full object-cover border-2 border-[#D4AF37] bg-[#0A1428] shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  );
};

export const DeveloperFooter: React.FC<{ className?: string }> = ({ className = '' }) => (
  <footer className={`w-full py-3 text-center border-t border-[#D4AF37]/40 bg-[#0A1428] ${className}`}>
    <p className="text-xs font-bold tracking-wide text-[#D4AF37]">{DEVELOPER_CREDIT}</p>
  </footer>
);

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1428]/85 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#D4AF37]/60 bg-[#12233F] p-6">
        <h3 className="text-lg font-bold text-[#F3CE68]">{title}</h3>
        <p className="mt-2 text-sm text-[#CBD5E1] leading-relaxed">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] rounded-lg px-4 py-2 text-sm abms-btn-secondary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[40px] rounded-lg px-5 py-2 text-sm ${
              danger ? 'abms-btn-danger' : 'border border-[#D4AF37] abms-gold-btn'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
