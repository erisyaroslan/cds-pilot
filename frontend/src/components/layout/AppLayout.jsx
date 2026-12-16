import { useState } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';

/**
 * Shell for every signed-in page: sidebar, top bar and a content column of
 * one consistent width, so the page edges never jump between pages.
 */
const AppLayout = ({ children }) => {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />

      <div className="min-w-0 lg:pl-64">
        <Header onMenu={() => setNavOpen(true)} />
        <main className="px-4 py-8 sm:px-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
};

export default AppLayout;
