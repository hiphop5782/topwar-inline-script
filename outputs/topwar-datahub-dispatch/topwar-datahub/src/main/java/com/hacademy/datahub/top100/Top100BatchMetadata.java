package com.hacademy.datahub.top100;

import java.util.regex.Pattern;

import tools.jackson.databind.JsonNode;

public record Top100BatchMetadata(
        String batchId,
        int batchIndex,
        int batchTotal,
        boolean batchCompleted
) {
    private static final int MAX_BATCH_ID_LENGTH = 120;
    private static final int MAX_SERVER_COUNT = 10_000;
    private static final Pattern SAFE_BATCH_ID =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]*$");

    public Top100BatchMetadata {
        batchId = batchId == null ? "" : batchId.trim();

        if (batchId.isBlank()) {
            throw new IllegalArgumentException("Top100 batchId is required");
        }
        if (batchId.length() > MAX_BATCH_ID_LENGTH || !SAFE_BATCH_ID.matcher(batchId).matches()) {
            throw new IllegalArgumentException("Invalid Top100 batchId");
        }
        if (batchTotal < 1 || batchTotal > MAX_SERVER_COUNT) {
            throw new IllegalArgumentException("Top100 batchTotal must be between 1 and " + MAX_SERVER_COUNT);
        }
        if (batchIndex < 1 || batchIndex > batchTotal) {
            throw new IllegalArgumentException("Top100 batchIndex must be between 1 and batchTotal");
        }
        if (batchCompleted && batchIndex != batchTotal) {
            throw new IllegalArgumentException(
                    "Top100 batchCompleted can be true only for the final batchIndex"
            );
        }
    }

    public static Top100BatchMetadata from(JsonNode payload) {
        if (payload == null || !payload.isObject()) {
            throw new IllegalArgumentException("Top100 payload must be a JSON object");
        }

        return new Top100BatchMetadata(
                requiredText(payload, "batchId"),
                requiredInt(payload, "batchIndex"),
                requiredInt(payload, "batchTotal"),
                payload.path("batchCompleted").asBoolean(false)
        );
    }

    public boolean isFinalItem() {
        return batchCompleted || batchIndex == batchTotal;
    }

    private static String requiredText(JsonNode payload, String field) {
        JsonNode value = payload.get(field);
        if (value == null || value.isNull() || value.stringValue().isBlank()) {
            throw new IllegalArgumentException("Top100 " + field + " is required");
        }
        return value.stringValue();
    }

    private static int requiredInt(JsonNode payload, String field) {
        JsonNode value = payload.get(field);
        if (value == null || !value.isIntegralNumber()) {
            throw new IllegalArgumentException("Top100 " + field + " must be an integer");
        }
        return value.asInt();
    }
}
