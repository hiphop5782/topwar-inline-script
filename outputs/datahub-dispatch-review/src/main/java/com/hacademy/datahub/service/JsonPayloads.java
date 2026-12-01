package com.hacademy.datahub.service;

import tools.jackson.databind.JsonNode;

import java.time.Instant;
import java.util.Optional;

final class JsonPayloads {
    private JsonPayloads() {}

    static long requiredServerId(JsonNode payload) {
        JsonNode node = first(payload, "serverId", "serverID", "server_id");
        if (node == null && payload.path("data").isObject()) {
            node = first(payload.path("data"), "serverId", "serverID", "server_id");
        }
        long value = node == null ? 0 : node.asLong(0);
        if (value <= 0) throw new IllegalArgumentException("serverId is required");
        return value;
    }

    static JsonNode requiredLocations(JsonNode payload) {
        JsonNode locations = payload.path("locations");
        if (!locations.isArray() && payload.path("data").isObject()) {
            locations = payload.path("data").path("locations");
        }
        if (!locations.isArray()) throw new IllegalArgumentException("locations array is required");
        return locations;
    }

    static Instant timestamp(JsonNode row, Instant fallback) {
        for (String field : new String[]{"lastSeenAt", "detectedAt", "foundAt", "cityRewardSeenAt", "time"}) {
            String value = row.path(field).asText("");
            if (!value.isBlank()) {
                try { return Instant.parse(value); } catch (Exception ignored) {}
            }
        }
        return fallback;
    }

    /**
     * 도둑 동일성 키.
     *
     * 게임 901 point의 id 계열 값이 있으면 serverId + id를 사용한다.
     * 이 키는 좌표를 포함하지 않으므로 같은 도둑이 이동해도 동일 항목으로 갱신된다.
     * id가 없는 경우에는 동일 개체 여부를 안전하게 판단할 수 없으므로 좌표를 fallback으로 사용한다.
     */
    static String thiefKey(JsonNode row, long fallbackServerId) {
        long serverId = Optional.ofNullable(first(row, "serverId", "serverID", "server_id"))
                .map(value -> value.asLong(fallbackServerId))
                .orElse(fallbackServerId);

        String objectId = text(row, "objectId", "id", "pointId", "oid", "uid");
        if (!objectId.isBlank()) {
            return serverId + ":id:" + objectId;
        }

        String x = text(row, "x", "posX");
        String y = text(row, "y", "posY");
        return serverId + ":location:" + x + ":" + y;
    }

    private static JsonNode first(JsonNode node, String... names) {
        if (node == null) return null;
        for (String name : names) if (node.has(name)) return node.get(name);
        return null;
    }

    private static String text(JsonNode node, String... names) {
        JsonNode found = first(node, names);
        return found == null ? "" : found.asText("");
    }
}
