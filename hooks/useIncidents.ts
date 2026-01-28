"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Incident, IncidentResponse } from "@/lib/types";

interface UseIncidentsOptions {
  pollInterval?: number;
  enableSSE?: boolean;
}

export function useIncidents(options: UseIncidentsOptions = {}) {
  const { pollInterval = 30000, enableSSE = true } = options;

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const seenIds = useRef(new Set<string>());

  // Fetch initial incidents
  const fetchIncidents = useCallback(async () => {
    try {
      const response = await fetch("/api/summary?limit=50");
      const data: IncidentResponse = await response.json();

      if (data.success) {
        // Update seen IDs
        data.incidents.forEach((inc) => seenIds.current.add(inc.id));

        setIncidents((prev) => {
          // Merge with existing, avoiding duplicates
          const existingIds = new Set(prev.map((i) => i.id));
          const newIncidents = data.incidents.filter(
            (i) => !existingIds.has(i.id),
          );
          return [...newIncidents, ...prev].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
        });
        setError(null);
      }
    } catch (err) {
      setError("Failed to fetch incidents");
      console.error("Error fetching incidents:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  // Add new incident (from SSE or polling)
  const addIncident = useCallback((incident: Incident) => {
    if (seenIds.current.has(incident.id)) return;

    seenIds.current.add(incident.id);
    setIncidents((prev) => [incident, ...prev]);
  }, []);

  // Set up SSE connection
  useEffect(() => {
    if (!enableSSE) return;

    const connectSSE = () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }

      const eventSource = new EventSource("/api/stream");
      eventSourceRef.current = eventSource;

      eventSource.onopen = () => {
        setConnected(true);
        console.log("SSE connected");
      };

      eventSource.onmessage = (event) => {
        try {
          const incident = JSON.parse(event.data) as Incident;
          addIncident(incident);
        } catch (err) {
          console.error("Error parsing SSE message:", err);
        }
      };

      eventSource.addEventListener("connected", () => {
        setConnected(true);
      });

      eventSource.onerror = () => {
        setConnected(false);
        console.log("SSE disconnected, reconnecting...");

        // Reconnect after delay
        setTimeout(() => {
          if (eventSourceRef.current?.readyState === EventSource.CLOSED) {
            connectSSE();
          }
        }, 5000);
      };
    };

    connectSSE();

    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [enableSSE, addIncident]);

  // Initial fetch
  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  // Polling fallback
  useEffect(() => {
    if (enableSSE && connected) return; // Don't poll if SSE is connected

    const interval = setInterval(fetchIncidents, pollInterval);
    return () => clearInterval(interval);
  }, [fetchIncidents, pollInterval, enableSSE, connected]);

  // Filter incidents by severity
  const filterBySeverity = useCallback(
    (severities: string[]) => {
      if (severities.length === 0) return incidents;
      return incidents.filter((inc) => severities.includes(inc.severity));
    },
    [incidents],
  );

  // Get severity counts
  const severityCounts = incidents.reduce(
    (acc, inc) => {
      acc[inc.severity] = (acc[inc.severity] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return {
    incidents,
    loading,
    error,
    connected,
    refresh: fetchIncidents,
    filterBySeverity,
    severityCounts,
    totalCount: incidents.length,
  };
}
