import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

interface PageTitleContextValue {
  title: string;
  setTitle: (title: string) => void;
}

const PageTitleContext = createContext<PageTitleContextValue | null>(null);

/** Holds the title shown in the Topbar. Pages set it with usePageTitle('Projects'). */
export function PageTitleProvider({ children }: { children: ReactNode }) {
  const [title, setTitle] = useState('');
  return (
    <PageTitleContext.Provider value={{ title, setTitle }}>{children}</PageTitleContext.Provider>
  );
}

export function useTopbarTitle(): string {
  return useContext(PageTitleContext)?.title ?? '';
}

/** Sets the browser tab title and (inside the app shell) the Topbar title. */
export function usePageTitle(title: string): void {
  const context = useContext(PageTitleContext);
  const setTitle = context?.setTitle;
  useEffect(() => {
    document.title = `${title} · SiteOps`;
    setTitle?.(title);
    return () => setTitle?.('');
  }, [title, setTitle]);
}
