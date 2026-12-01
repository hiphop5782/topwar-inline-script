package com.hacademy.datahub.service;

import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

@Component
public class RequestDeduplicator {
    private static final int MAX_ENTRIES = 100_000;
    private final Map<String, Boolean> seen = new LinkedHashMap<>(1024, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Boolean> eldest) {
            return size() > MAX_ENTRIES;
        }
    };

    public synchronized boolean first(String scannerId, String requestId) {
        if (requestId == null || requestId.isBlank()) return true;
        return seen.putIfAbsent(scannerId + ":" + requestId, Boolean.TRUE) == null;
    }
}
