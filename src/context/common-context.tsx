'use client';
import { createContext, useContext, useState } from 'react';

type CommonContextValue = {
  showLoadingModal: boolean;
  setShowLoadingModal: (v: boolean) => void;
  showGeneratingModal: boolean;
  setShowGeneratingModal: (v: boolean) => void;
};

const CommonContext = createContext<CommonContextValue | null>(null);
const RemakeCampaignContext = createContext(false);

export const CommonProvider = ({ children, remakeActive = false }: { children: React.ReactNode; remakeActive?: boolean }) => {

  const [showLoadingModal, setShowLoadingModal] = useState(false);
  const [showGeneratingModal, setShowGeneratingModal] = useState(false);



  return (
    <CommonContext.Provider
      value={{
        showLoadingModal, setShowLoadingModal,
        showGeneratingModal, setShowGeneratingModal,
      }}
    >
      <RemakeCampaignContext.Provider value={remakeActive}>{children}</RemakeCampaignContext.Provider>
    </CommonContext.Provider>
  );

}

export const useRemakeCampaignActive = () => useContext(RemakeCampaignContext);

export const useCommonContext = (): CommonContextValue => {
  const ctx = useContext(CommonContext);
  if (!ctx) throw new Error('useCommonContext must be used within CommonProvider');
  return ctx;
};
