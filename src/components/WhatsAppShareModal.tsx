import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, MessageCircle, Share2, X } from 'lucide-react';
import {
  downloadPreparedJpeg,
  openWhatsAppAppChooserLink,
  PreparedWhatsAppShare,
  triggerNativeWhatsAppFileShare,
} from '../utils/exporters';

interface WhatsAppShareModalProps {
  prepared: PreparedWhatsAppShare | null;
  onClose: () => void;
  onSharedSuccess?: (msg: string) => void;
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  prepared,
  onClose,
  onSharedSuccess,
}) => {
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  const previewUrl = useMemo(() => {
    if (!prepared) return null;
    return URL.createObjectURL(prepared.blob);
  }, [prepared]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    setStatusNote(null);
    setCopiedText(false);
  }, [prepared]);

  if (!prepared) return null;

  const sizeMb = (prepared.blob.size / (1024 * 1024)).toFixed(2);
  const resolutionLabel = `${prepared.width} × ${prepared.height} px`;

  const handleNativeShareClick = async () => {
    setStatusNote(null);
    const result = await triggerNativeWhatsAppFileShare(prepared);
    if (result === 'shared') {
      onSharedSuccess?.(
        `Shared 8K HD JPEG (${resolutionLabel}) via WhatsApp / Business / Dual App.`
      );
      onClose();
      return;
    }
    if (result === 'cancelled') {
      setStatusNote('Share cancelled. Tap again when ready to pick WhatsApp, WhatsApp Business, or Dual WhatsApp.');
      return;
    }
    // Browser blocked file share (e.g. desktop / embedded iframe): download 8K JPEG & open WhatsApp app chooser
    openWhatsAppAppChooserLink(prepared);
    setStatusNote(
      `Saved ${prepared.fileName} (${resolutionLabel}) and opened WhatsApp chooser — attach the downloaded 8K HD JPEG in the selected chat.`
    );
  };

  const handleSaveJpegOnly = () => {
    downloadPreparedJpeg(prepared);
    setStatusNote(`Downloaded ${prepared.fileName} (${resolutionLabel}, ${sizeMb} MB JPEG).`);
  };

  const handleOpenWhatsAppApps = () => {
    openWhatsAppAppChooserLink(prepared);
    setStatusNote(
      `8K HD JPEG saved (${prepared.fileName}) and WhatsApp / WhatsApp Business / Dual App opened. Select the contact and attach the downloaded JPEG.`
    );
  };

  const handleCopyText = async () => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(prepared.plainText);
        setCopiedText(true);
        setTimeout(() => setCopiedText(false), 2500);
      } catch {
        setStatusNote('Clipboard write was blocked by browser permissions.');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="Share 8K HD JPEG to WhatsApp"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#D4AF37]/65 bg-[#0F1B33] p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#223557] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#F8FAFC] flex items-center gap-2">
              <MessageCircle className="h-4 w-4 text-emerald-400" />
              Share 8K HD JPEG to WhatsApp
            </h3>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Choose WhatsApp, WhatsApp Business, or Dual WhatsApp to send this 8K HD JPEG directly to any contact.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close WhatsApp share modal"
            className="rounded-lg p-1.5 text-[#94A3B8] hover:bg-[#162B4D] hover:text-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 8K HD JPEG Preview */}
        {previewUrl && (
          <div className="rounded-xl border border-[#263B5E] bg-[#08101F] p-2">
            <img
              src={previewUrl}
              alt={prepared.shareTitle}
              className="mx-auto max-h-56 w-full rounded-lg object-contain"
            />
          </div>
        )}

        {/* Format & Resolution Details */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5E1] border-b border-[#223557] pb-3">
          <span>
            Format: <strong className="text-[#F8FAFC]">JPEG (.jpg)</strong>
          </span>
          <span className="font-mono-num">
            Resolution: <strong className="text-[#D6B46C]">{resolutionLabel} (8K HD)</strong>
          </span>
          <span className="font-mono-num">
            Size: <strong className="text-[#F8FAFC]">{sizeMb} MB</strong>
          </span>
        </div>

        {statusNote && (
          <div className="rounded-lg border border-[#C5A059]/55 bg-[#11203B] px-3 py-2 text-xs text-[#E2E8F0]">
            {statusNote}
          </div>
        )}

        {/* Primary Share Sheet Trigger */}
        <div className="space-y-2.5">
          {prepared.supportsNativeFileShare ? (
            <button
              type="button"
              onClick={() => void handleNativeShareClick()}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl px-4 text-sm whitespace-nowrap abms-btn-whatsapp"
            >
              <Share2 className="h-4 w-4" />
              Choose WhatsApp / Business / Dual WhatsApp
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenWhatsAppApps}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl px-4 text-sm whitespace-nowrap abms-btn-whatsapp"
            >
              <ExternalLink className="h-4 w-4" />
              Save 8K JPEG & Open WhatsApp / Business
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleSaveJpegOnly}
              className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs whitespace-nowrap abms-btn-secondary"
            >
              <Download className="h-3.5 w-3.5 text-[#F3CE68]" />
              Save 8K JPEG
            </button>

            <button
              type="button"
              onClick={handleOpenWhatsAppApps}
              className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs whitespace-nowrap abms-btn-secondary"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
              Open WhatsApp App
            </button>

            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs whitespace-nowrap abms-btn-secondary"
            >
              {copiedText ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#F3CE68]" />
              )}
              {copiedText ? 'Copied Details' : 'Copy Details'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
