import React, { createContext, useContext, useEffect, useState } from 'react';

const ClockContext = createContext<number>(Date.now());

export function ClockProvider({ children }: { children: React.ReactNode }) {
  const [currentTime, setCurrentTime] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return <ClockContext.Provider value={currentTime}>{children}</ClockContext.Provider>;
}

export const useClock = (): number => useContext(ClockContext);
