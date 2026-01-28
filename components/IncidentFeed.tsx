'use client';

import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowsClockwiseIcon,
  FunnelIcon,
  WarningCircleIcon,
  WifiHighIcon,
  WifiSlashIcon,
  PulseIcon,
  CaretDownIcon
} from '@phosphor-icons/react';
import { useIncidents } from '@/hooks/useIncidents';
import { IncidentCard } from './IncidentCard';

const SEVERITY_FILTERS = [
  { value: 'critical', label: 'Critical', color: 'bg-red-500' },
  { value: 'high', label: 'High', color: 'bg-orange-500' },
  { value: 'medium', label: 'Medium', color: 'bg-yellow-500' },
  { value: 'low', label: 'Low', color: 'bg-blue-500' },
];

export function IncidentFeed() {
  const { incidents, loading, error, connected, refresh, severityCounts, totalCount } = useIncidents();
  const [selectedSeverities, setSelectedSeverities] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const filteredIncidents = useMemo(() => {
    if (selectedSeverities.length === 0) return incidents;
    return incidents.filter(inc => selectedSeverities.includes(inc.severity));
  }, [incidents, selectedSeverities]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refresh();
    setTimeout(() => setIsRefreshing(false), 500);
  };

  const toggleSeverity = (severity: string) => {
    setSelectedSeverities(prev =>
      prev.includes(severity)
        ? prev.filter(s => s !== severity)
        : [...prev, severity]
    );
  };

  const clearFilters = () => {
    setSelectedSeverities([]);
  };

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="sticky top-0 z-10 backdrop-blur-xl border-2 -mx-4 px-4 py-4 mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <PulseIcon className="text-blue-500" weight="bold" />
              Incident Feed
            </h2>

            {/* Connection status */}
            <div className={`flex items-center gap-1.5 px-2 py-1 border-2 text-xs ${connected ? 'bg-green-50 text-green-500 border-green-500' : 'bg-yellow-50 text-yellow-500 border-yellow-500'
              }`}>
              {connected ? <WifiHighIcon size={12} weight="bold" /> : <WifiSlashIcon size={12} weight="bold" />}
              {connected ? 'Live' : 'Polling'}
            </div>

            {/* Total count */}
            <span className="text-sm text-gray-600">
              {totalCount} incident{totalCount !== 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Filter button */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`flex items-center gap-2 px-3 py-2 transition-colors cursor-pointer border-2 border-black hover:bg-black hover:text-white ${selectedSeverities.length > 0
                ? 'text-blue-500'
                : 'text-black'
                }`}
            >
              <FunnelIcon size={16} weight="bold" />
              <span className="text-sm">Filter</span>
              {selectedSeverities.length > 0 && (
                <span className="bg-blue-500 text-white text-xs px-1.5 ">
                  {selectedSeverities.length}
                </span>
              )}
              <CaretDownIcon size={14} className={`transition-transform ${showFilters ? 'rotate-180' : ''}`} weight="bold" />
            </button>

            {/* Refresh button */}
            <button
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="p-2 transition-colors disabled:opacity-60 border-2 border-black hover:bg-black hover:text-white cursor-pointer"
            >
              <ArrowsClockwiseIcon size={18} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Filter panel */}
        <AnimatePresence>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="pt-4 flex items-center gap-3 flex-wrap">
                <span className="text-sm text-gray-600 text-medium">Severity:</span>
                {SEVERITY_FILTERS.map(filter => (
                  <button
                    key={filter.value}
                    onClick={() => toggleSeverity(filter.value)}
                    className={`flex items-center gap-2 px-3 py-1.5 text-sm border-2 border-black transition-all cursor-pointer ${selectedSeverities.includes(filter.value)
                      ? ' bg-black ring-black text-white'
                      : 'text-black hover:bg-black hover:text-white'
                      }`}
                  >
                    <span className={`w-2 h-2 ${filter.color}`} />
                    {filter.label}
                    {severityCounts[filter.value] && (
                      <span className="text-gray-500">({severityCounts[filter.value]})</span>
                    )}
                  </button>
                ))}
                {selectedSeverities.length > 0 && (
                  <button
                    onClick={clearFilters}
                    className="text-sm text-gray-600 hover:text-gray-400 transition-colors ml-2 cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Loading state */}
      {loading && incidents.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-500 mb-4" />
          <p>Loading incidents...</p>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="flex items-center gap-3 p-4 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 mb-6">
          <WarningCircleIcon size={20} weight="duotone" />
          <span>{error}</span>
          <button onClick={handleRefresh} className="ml-auto text-sm underline">
            Retry
          </button>
        </div>
      )}

      {/* Empty state */}
      {!loading && incidents.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20">
          <WarningCircleIcon size={48} className="mb-4" weight="bold" />
          <h3 className="text-2xl font-bold text-gray-700 mb-2">No incidents yet</h3>
          <p className="text-sm text-center max-w-md mb-4">
            The system is monitoring GitHub activity. Incidents will appear here when suspicious patterns are detected.
          </p>
          <button
            onClick={handleRefresh}
            className="px-4 py-2 cursor-pointer bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            Check for updates
          </button>
        </div>
      )}

      {/* Filtered empty state */}
      {!loading && incidents.length > 0 && filteredIncidents.length === 0 && (
        <div className="flex flex-col items-center justify-center py-12 text-gray-400">
          <FunnelIcon size={36} className="mb-4 text-gray-600" weight="bold" />
          <h3 className="text-lg font-medium text-gray-300 mb-2">No matching incidents</h3>
          <p className="text-sm mb-4">Try adjusting your filters</p>
          <button
            onClick={clearFilters}
            className="text-blue-400 hover:text-blue-300 transition-colors"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Incident list */}
      <div className="space-y-4">
        <AnimatePresence mode="popLayout">
          {filteredIncidents.map((incident, index) => (
            <IncidentCard
              key={incident.id}
              incident={incident}
              isNew={index === 0}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
