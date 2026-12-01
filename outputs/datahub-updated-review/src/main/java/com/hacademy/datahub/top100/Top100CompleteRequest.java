package com.hacademy.datahub.top100;

public record Top100CompleteRequest(
        String batchId,
        Integer expectedServers
) {
    public Top100CompleteRequest {
        batchId = batchId == null ? "" : batchId.trim();

        if (batchId.isBlank()) {
            throw new IllegalArgumentException("Top100 batchId is required");
        }
        if (expectedServers != null
                && (expectedServers < 1 || expectedServers > 10_000)) {
            throw new IllegalArgumentException(
                    "Top100 expectedServers must be between 1 and 10000"
            );
        }
    }
}
