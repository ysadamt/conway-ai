'use client';

import { useState, useEffect } from 'react';
import {
  ShieldCheckIcon,
  PulseIcon,
  WarningIcon,
  GearIcon,
  PlayIcon,
  StopIcon,
  LightningIcon,
  DatabaseIcon,
  WifiHighIcon,
  ShieldChevronIcon,
  ShieldStarIcon
} from '@phosphor-icons/react';

interface HealthStatus {
  status: string;
  timestamp: string;
  rateLimit: {
    remaining: number;
    reset_at: string;
  };
  polling: {
    isPolling: boolean;
    lastSeenEventId: string | null;
  };
  queue: {
    pending: number;
    processing: number;
    completed: number;
    failed: number;
  };
  sseConnections: number;
}

export function StatusBar() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const response = await fetch('/api/health');
        const data = await response.json();
        setHealth(data);
        setIsPolling(data.polling?.isPolling || false);
      } catch (error) {
        console.error('Failed to fetch health status:', error);
      }
    };

    fetchHealth();
    const interval = setInterval(fetchHealth, 10000);
    return () => clearInterval(interval);
  }, []);

  const handleStartPolling = async () => {
    try {
      await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start' }),
      });
      setIsPolling(true);
    } catch (error) {
      console.error('Failed to start polling:', error);
    }
  };

  const handleStopPolling = async () => {
    try {
      await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'stop' }),
      });
      setIsPolling(false);
    } catch (error) {
      console.error('Failed to stop polling:', error);
    }
  };

  const handleGenerateSynthetic = async () => {
    try {
      await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'synthetic', count: 5 }),
      });
    } catch (error) {
      console.error('Failed to generate synthetic data:', error);
    }
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 backdrop-blur-sm border-t-2 border-gray-800 z-50">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex items-center justify-between h-12">
          {/* Left side - Status indicators */}
          <div className="flex items-center gap-4 text-sm">
            {/* System status */}
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${health?.status === 'healthy' ? 'bg-green-500' : 'bg-yellow-500'} animate-pulse`} />
              <span>System {health?.status || 'checking...'}</span>
            </div>

            {/* Rate limit */}
            {health?.rateLimit && (
              <div className="flex items-center gap-1.5">
                <PulseIcon size={14} weight="duotone" />
                <span>
                  Rate: {health.rateLimit.remaining}/5000
                </span>
              </div>
            )}

            {/* Queue status */}
            {health?.queue && (
              <div className="flex items-center gap-1.5">
                <DatabaseIcon size={14} weight="duotone" />
                <span>
                  Queue: {health.queue.pending} pending
                </span>
              </div>
            )}

            {/* SSE connections */}
            {health?.sseConnections !== undefined && (
              <div className="flex items-center gap-1.5">
                <WifiHighIcon size={14} weight="duotone" />
                <span>
                  {health.sseConnections} connection{health.sseConnections !== 1 ? 's' : ''}
                </span>
              </div>
            )}
          </div>

          {/* Right side - Controls */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowControls(!showControls)}
              className="p-2 rounded-lg text-black hover:bg-gray-200 transition-colors"
            >
              <GearIcon size={18} weight="duotone" />
            </button>
          </div>
        </div>

        {/* Expanded controls */}
        {showControls && (
          <div className="py-3 border-t border-gray-800 flex items-center gap-3">
            <span className="text-sm text-gray-400">Controls:</span>

            {!isPolling ? (
              <button
                onClick={handleStartPolling}
                className="flex items-center gap-2 px-3 py-1.5 bg-green-600 hover:bg-green-500 text-white text-sm transition-colors"
              >
                <PlayIcon size={14} weight="duotone" />
                Start Polling
              </button>
            ) : (
              <button
                onClick={handleStopPolling}
                className="flex items-center gap-2 px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-sm transition-colors"
              >
                <StopIcon size={14} weight="duotone" />
                Stop Polling
              </button>
            )}

            <button
              onClick={handleGenerateSynthetic}
              className="flex items-center gap-2 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-sm transition-colors"
            >
              <LightningIcon size={14} weight="duotone" />
              Generate Test Incidents
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Header() {
  return (
    <header className="border-b-2 border-black ">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldStarIcon className="w-14 h-14" weight="bold" />
            <div>
              <h1 className="text-2xl font-black">AEGIS</h1>
              <p className="text-sm font-medium">GitHub Activity Threat Monitor</p>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <div className="text-sm">Monitoring</div>
              <div className="font-medium">Global GitHub Events</div>
            </div>
            <div className="w-0.5 h-10 bg-black" />
            <a
              href="https://github.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-4 py-2 border-black border-2 hover:bg-black hover:text-white transition-colors font-medium"
            >
              <WarningIcon size={18} weight="bold" />
              <span>View on GitHub</span>
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}
