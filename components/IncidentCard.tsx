'use client';

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import {
  CaretDownIcon,
  CaretUpIcon,
  ArrowSquareOutIcon,
  WarningIcon,
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  UserIcon,
  GitBranchIcon
} from '@phosphor-icons/react';
import { Incident, SEVERITY_CONFIG, PATTERN_ICONS, PATTERN_TITLES } from '@/lib/types';

interface IncidentCardProps {
  incident: Incident;
  isNew?: boolean;
}

export function IncidentCard({ incident, isNew = false }: IncidentCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  const severityConfig = SEVERITY_CONFIG[incident.severity] || SEVERITY_CONFIG.low;
  const patternIcon = PATTERN_ICONS[incident.patternType] || '⚠️';
  const patternTitle = PATTERN_TITLES[incident.patternType] || incident.patternType;

  const toggleExpanded = useCallback(() => {
    setExpanded(prev => !prev);
    if (expanded) setShowRaw(false);
  }, [expanded]);

  const timeAgo = incident.createdAt
    ? formatDistanceToNow(new Date(incident.createdAt), { addSuffix: true })
    : 'Unknown';

  return (
    <motion.div
      initial={isNew ? { opacity: 0, y: -20, scale: 0.95 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3 }}
      className={`
        relative border-2 backdrop-blur-sm
        ${severityConfig.bg} ${severityConfig.border}
        ${isNew ? `shadow-lg ${severityConfig.glow}` : 'shadow-md'}
        transition-all duration-200 hover:shadow-lg
      `}
    >
      {/* Severity indicator line */}
      <div
        className={`absolute left-0 top-0 bottom-0 w-1 ${incident.severity === 'critical' ? 'bg-red-500' :
          incident.severity === 'high' ? 'bg-orange-500' :
            incident.severity === 'medium' ? 'bg-yellow-500' :
              'bg-blue-500'
          }`}
      />

      {/* Main content */}
      <div className="p-4 pl-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            {/* Pattern type and severity */}
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xl">{patternIcon}</span>
              <span className={`font-semibold ${severityConfig.color}`}>
                {patternTitle}
              </span>
              <span className={`
                px-2 py-0.5 border-2 text-xs font-medium uppercase
                ${incident.severity === 'critical' ? 'bg-red-50 text-red-500 border-red-500' :
                  incident.severity === 'high' ? 'bg-orange-50 text-orange-500 border-orange-500' :
                    incident.severity === 'medium' ? 'bg-yellow-50 text-yellow-500 border-yellow-500' :
                      'bg-blue-50 text-blue-500 border-blue-500'}
              `}>
                {incident.severity}
              </span>
              {/* Threat score badge */}
              <span className="ml-auto text-sm">
                Threat Score: <span className={`font-bold ${severityConfig.color}`}>
                  {incident.threatScore}
                </span>/100
              </span>
            </div>

            {/* Repository */}
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <GitBranchIcon size={14} className="text-gray-500" />
              <a
                href={`https://github.com/${incident.repoName}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-blue-400 transition-colors flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {incident.repoName}
                <ArrowSquareOutIcon size={12} />
              </a>
            </div>

            {/* Actor and time */}
            <div className="flex items-center gap-4 mt-2 text-xs text-gray-600">
              {incident.actor.login && (
                <div className="flex items-center gap-1">
                  {incident.actor.avatar ? (
                    <img
                      src={incident.actor.avatar}
                      alt={incident.actor.login}
                      className="w-4 h-4 rounded-full"
                    />
                  ) : (
                    <UserIcon size={12} />
                  )}
                  <span>{incident.actor.login}</span>
                </div>
              )}
              <div className="flex items-center gap-1">
                <ClockIcon size={12} />
                <span>{timeAgo}</span>
              </div>
              <span className="text-gray-600">•</span>
              <span className="text-gray-500">{incident.eventType}</span>
            </div>
          </div>

          {/* Expand button */}
          <button
            onClick={toggleExpanded}
            className="p-2 rounded-lg hover:bg-white/5 transition-colors text-gray-600 cursor-pointer hover:text-white"
          >
            {expanded ? <CaretUpIcon size={20} /> : <CaretDownIcon size={20} />}
          </button>
        </div>

        {/* Summary preview (always visible) */}
        <div className="mt-3 text-sm text-gray-700">
          <div className="flex items-start gap-2">
            <WarningIcon size={14} className="text-yellow-500 mt-0.5 shrink-0" />
            <span className="line-clamp-2">
              {incident.summary.rootCause[0] || 'Analyzing incident...'}
            </span>
          </div>
        </div>
      </div>

      {/* Expanded content */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-4 pt-4">
              {/* Summary sections */}
              <div className="grid gap-4 md:grid-cols-3">
                {/* Root Cause */}
                <SummarySection
                  title="Root Cause"
                  items={incident.summary.rootCause}
                  icon={<XCircleIcon size={16} className="text-red-400" />}
                  color="red"
                />

                {/* Impact */}
                <SummarySection
                  title="Impact"
                  items={incident.summary.impact}
                  icon={<WarningIcon size={16} className="text-orange-400" />}
                  color="orange"
                />

                {/* Next Steps */}
                <SummarySection
                  title="Next Steps"
                  items={incident.summary.nextSteps}
                  icon={<CheckCircleIcon size={16} className="text-green-400" />}
                  color="green"
                />
              </div>

              {/* Signals */}
              {incident.signals && incident.signals.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    Detected Signals
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {incident.signals.map((signal, idx) => (
                      <div
                        key={idx}
                        className="px-2 py-1 border-2 border-black text-xs text-gray-700 flex items-center gap-1"
                        title={signal.evidence.join('\n')}
                      >
                        <span className="w-1.5 h-1.5 bg-yellow-500" />
                        {signal.description}
                        <span className="text-gray-500">
                          ({Math.round(signal.confidence * 100)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Log snippets */}
              {incident.logSnippets && incident.logSnippets.length > 0 && (
                <div className="mt-4">
                  <h4 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2">
                    Log Snippets
                  </h4>
                  <div className="border-2 p-3 font-mono text-xs text-gray-700 overflow-x-auto">
                    {incident.logSnippets.map((snippet, idx) => (
                      <div key={idx} className="whitespace-pre-wrap">{snippet}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw JSON toggle */}
              <div className="mt-4 border-t border-gray-800/50 pt-4">
                <button
                  onClick={() => setShowRaw(!showRaw)}
                  className="text-xs text-gray-600 hover:text-gray-700 transition-colors cursor-pointer flex items-center gap-1"
                >
                  {showRaw ? <CaretUpIcon size={14} /> : <CaretDownIcon size={14} />}
                  {showRaw ? 'Hide' : 'Show'} Raw Event JSON
                </button>

                <AnimatePresence>
                  {showRaw && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="mt-2"
                    >
                      <pre className="border-2 p-4 text-xs text-gray-700 overflow-x-auto max-h-96 overflow-y-auto">
                        {JSON.stringify(incident.rawPayload, null, 2)}
                      </pre>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SummarySection({
  title,
  items,
  icon,
  color
}: {
  title: string;
  items: string[];
  icon: React.ReactNode;
  color: string;
}) {
  return (
    <div className="border-2 p-3">
      <h4 className="text-sm font-semibold text-gray-600 uppercase tracking-wide mb-2 flex items-center gap-2">
        {icon}
        {title}
      </h4>
      <ul className="space-y-1.5">
        {items.map((item, idx) => (
          <li key={idx} className="text-sm text-gray-700 flex items-start gap-2">
            <span className={`mt-1.5 w-1 h-1 shrink-0 bg-${color}-500`} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
