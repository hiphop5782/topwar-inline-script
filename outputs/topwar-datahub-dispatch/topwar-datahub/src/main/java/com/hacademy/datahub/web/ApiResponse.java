package com.hacademy.datahub.web;

import java.time.Instant;

public record ApiResponse(boolean ok, String dataset, int accepted, String requestId, Instant receivedAt) {
    public static ApiResponse accepted(String dataset, int accepted, String requestId) {
        return new ApiResponse(true, dataset, accepted, requestId, Instant.now());
    }
}
