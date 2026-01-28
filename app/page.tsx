'use client';

import { IncidentFeed } from '@/components/IncidentFeed';
import { ThreatDashboard } from '@/components/ThreatDashboard';
import { StatusBar, Header } from '@/components/StatusBar';
import { useIncidents } from '@/hooks/useIncidents';

export default function Home() {
  const { incidents } = useIncidents();

  return (
    <div className="min-h-screen bg-white text-black pb-16">
      <Header />

      <main className="max-w-7xl mx-auto px-4 py-8">
        <ThreatDashboard incidents={incidents} />
        <IncidentFeed />
      </main>

      <StatusBar />
    </div>
  );
}
