'use client';

import { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  TrendUpIcon,
  WarningIcon,
  ShieldCheckIcon,
  PulseIcon,
  ClockIcon,
  FireIcon
} from '@phosphor-icons/react';
import { Incident, SEVERITY_CONFIG } from '@/lib/types';

interface ThreatDashboardProps {
  incidents: Incident[];
}

export function ThreatDashboard({ incidents }: ThreatDashboardProps) {
  const stats = useMemo(() => {
    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    const recentIncidents = incidents.filter(
      i => new Date(i.createdAt).getTime() > oneHourAgo
    );

    const severityCounts = incidents.reduce((acc, i) => {
      acc[i.severity] = (acc[i.severity] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const avgThreatScore = incidents.length > 0
      ? Math.round(incidents.reduce((sum, i) => sum + i.threatScore, 0) / incidents.length)
      : 0;

    const topRepos = Object.entries(
      incidents.reduce((acc, i) => {
        acc[i.repoName] = (acc[i.repoName] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    ).sort((a, b) => b[1] - a[1]).slice(0, 5);

    const topPatterns = Object.entries(
      incidents.reduce((acc, i) => {
        acc[i.patternType] = (acc[i.patternType] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    ).sort((a, b) => b[1] - a[1]).slice(0, 5);

    return {
      total: incidents.length,
      recentCount: recentIncidents.length,
      critical: severityCounts.critical || 0,
      high: severityCounts.high || 0,
      medium: severityCounts.medium || 0,
      low: severityCounts.low || 0,
      avgThreatScore,
      topRepos,
      topPatterns,
    };
  }, [incidents]);

  // Threat level indicator
  const getThreatLevel = () => {
    if (stats.critical > 0 || stats.avgThreatScore >= 70) return { level: 'Critical', color: 'red' };
    if (stats.high > 2 || stats.avgThreatScore >= 50) return { level: 'Elevated', color: 'orange' };
    if (stats.medium > 5 || stats.avgThreatScore >= 30) return { level: 'Moderate', color: 'yellow' };
    return { level: 'Low', color: 'green' };
  };

  const threatLevel = getThreatLevel();

  return (
    <div className="mb-8">
      {/* Main stats grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {/* Threat Level */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`p-4 border-2 backdrop-blur-sm ${threatLevel.color === 'red' ? 'bg-red-50 border-red-500' :
            threatLevel.color === 'orange' ? 'bg-orange-50 border-orange-500' :
              threatLevel.color === 'yellow' ? 'bg-yellow-50 border-yellow-500' :
                'bg-green-50 border-green-500'
            }`}
        >
          <div className="flex items-center gap-1 font-medium text-sm mb-1">
            <ShieldCheckIcon size={16} weight="bold" />
            Threat Level
          </div>
          <div className={`text-2xl font-bold ${threatLevel.color === 'red' ? 'text-red-500' :
            threatLevel.color === 'orange' ? 'text-orange-500' :
              threatLevel.color === 'yellow' ? 'text-yellow-500' :
                'text-green-500'
            }`}>
            {threatLevel.level}
          </div>
        </motion.div>

        {/* Total Incidents */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="p-4 border-2"
        >
          <div className="flex items-center gap-1 font-medium text-sm mb-1">
            <PulseIcon size={16} weight="bold" />
            Total Incidents
          </div>
          <div className="text-2xl font-bold">
            {stats.total}
          </div>
          <div className="text-xs text-gray-500">
            {stats.recentCount} in last hour
          </div>
        </motion.div>

        {/* Avg Threat Score */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="p-4 border-2"
        >
          <div className="flex items-center gap-1 font-medium text-sm mb-1">
            <TrendUpIcon size={16} weight="bold" />
            Avg Threat Score
          </div>
          <div className="text-2xl font-bold">
            {stats.avgThreatScore}
            <span className="text-sm text-gray-500">/100</span>
          </div>
        </motion.div>

        {/* Critical/High */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="p-4 border-2 border-gray-800"
        >
          <div className="flex items-center gap-1 font-medium text-sm mb-1">
            <FireIcon size={16} weight="bold" />
            Critical / High
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold text-red-500">{stats.critical}</span>
            <span className="text-xl">/</span>
            <span className="text-2xl font-bold text-orange-500">{stats.high}</span>
          </div>
        </motion.div>
      </div>

      {/* Severity breakdown bar */}
      <motion.div
        initial={{ opacity: 0, scaleX: 0 }}
        animate={{ opacity: 1, scaleX: 1 }}
        className="h-2 bg-gray-200 overflow-hidden flex"
        style={{ originX: 0 }}
      >
        {stats.total > 0 && (
          <>
            <div
              className="h-full bg-red-500 transition-all duration-500"
              style={{ width: `${(stats.critical / stats.total) * 100}%` }}
            />
            <div
              className="h-full bg-orange-500 transition-all duration-500"
              style={{ width: `${(stats.high / stats.total) * 100}%` }}
            />
            <div
              className="h-full bg-yellow-500 transition-all duration-500"
              style={{ width: `${(stats.medium / stats.total) * 100}%` }}
            />
            <div
              className="h-full bg-blue-500 transition-all duration-500"
              style={{ width: `${(stats.low / stats.total) * 100}%` }}
            />
          </>
        )}
      </motion.div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-2 text-xs text-gray-600 justify-end">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 bg-red-500" /> Critical ({stats.critical})
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 bg-orange-500" /> High ({stats.high})
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 bg-yellow-500" /> Medium ({stats.medium})
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 bg-blue-500" /> Low ({stats.low})
        </span>
      </div>
    </div>
  );
}
