import React from 'react';
import { APP_FULL_NAME, APP_SHORT_NAME, BUSINESS_INFO } from '../types/abms';
import { AbmsLogo, DeveloperFooter } from './AbmsBranding';

export const SplashScreen: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#0A1428] text-[#E2E8F0]">
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <AbmsLogo size={132} />
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-[#F3CE68]">{APP_SHORT_NAME}</h1>
        <p className="mt-2 text-lg font-bold abms-gold-heading">{APP_FULL_NAME}</p>
        <p className="mt-1 text-sm font-semibold text-[#CBD5E1]">{BUSINESS_INFO.companyName}</p>
        <div className="mt-8 h-1.5 w-48 overflow-hidden rounded-full bg-[#12233F] border border-[#D4AF37]/50">
          <div className="h-full w-2/3 rounded-full bg-[#D4AF37]" />
        </div>
      </div>
      <DeveloperFooter />
    </div>
  );
};
