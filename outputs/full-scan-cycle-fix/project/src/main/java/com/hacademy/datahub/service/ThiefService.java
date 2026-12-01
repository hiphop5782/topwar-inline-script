package com.hacademy.datahub.service;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class ThiefService {
    public static final String DATASET = "thieves";
    private static final String PATH = "thieves/thieves.json";

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;
    private final DirtyRegistry dirtyRegistry;
    private final DataHubProperties properties;
    private final ThiefHeatmapService heatmap;

    public ThiefService(AtomicJsonStorage storage,
                        ObjectMapper objectMapper,
                        DirtyRegistry dirtyRegistry,
                        DataHubProperties properties,
                        ThiefHeatmapService heatmap) {
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.dirtyRegistry = dirtyRegistry;
        this.properties = properties;
        this.heatmap = heatmap;
    }

    /**
     * 도둑 수집 결과를 반영한다.
     *
     * 1) 일반 발견 요청: serverId + id 기준 UPSERT
     * 2) 부분 스캔 요청: confirmedScanCells 안에서 이번 요청에 없는 기존 도둑 삭제 후 UPSERT
     * 3) 완료 스냅샷 요청: 해당 서버의 기존 도둑 전체를 제거하고 현재 locations로 교체
     *
     * 완료 스냅샷 판정은 mode=snapshot 또는 completed=true를 우선 사용한다.
     * 기존 사용자스크립트 호환을 위해 scannedAt만 있고 scanProgress가 없는 요청도
     * 완료 스냅샷으로 처리한다.
     */
    public synchronized int mergeDetected(JsonNode payload) throws IOException {
        long serverId = JsonPayloads.requiredServerId(payload);
        JsonNode incoming = JsonPayloads.requiredLocations(payload);
        Instant now = Instant.now();
        Map<String, JsonNode> rows = loadFresh(now);

        Map<String, JsonNode> normalizedIncoming = new LinkedHashMap<>();
        List<JsonNode> observed = new ArrayList<>();
        incoming.forEach(row -> {
            JsonNode normalized = normalizeIncoming(row, serverId, now);
            normalizedIncoming.put(JsonPayloads.thiefKey(normalized, serverId), normalized);
            observed.add(normalized);
        });

        if (isCompletedSnapshot(payload)) {
            // 서버 전체 조사가 정상 완료된 결과는 authoritative snapshot이다.
            // locations=[] 역시 "현재 이 서버에 도둑이 없음"을 의미하므로 기존 행을 모두 지운다.
            rows.entrySet().removeIf(entry -> rowServerId(entry.getValue()) == serverId);
        } else {
            removeMissingFromConfirmedCells(rows, normalizedIncoming.keySet(), payload, serverId);
        }

        // 같은 serverId + id이면 기존 좌표를 새 좌표로 덮어쓴다.
        normalizedIncoming.forEach(rows::put);

        // 만료/삭제될 수 있는 활성 도둑 목록과 별도로 영구 출현 좌표를 누적한다.
        // 기존 thieves.json을 덮어쓰기 전에 실행하여 최초 배포 시 기존 좌표도 이관한다.
        heatmap.record(serverId, observed, now);

        write(rows, now);
        dirtyRegistry.mark(DATASET);
        return incoming.size();
    }

    @Scheduled(fixedDelayString = "${topwar.retention.cleanup-interval:60000}")
    public synchronized void removeExpired() throws IOException {
        JsonNode before = storage.readData(PATH).orElse(null);
        if (before == null || !before.path("locations").isArray()) return;

        Instant now = Instant.now();
        int previousCount = before.path("locations").size();
        Map<String, JsonNode> rows = loadFresh(now);

        if (rows.size() != previousCount) {
            write(rows, now);
            dirtyRegistry.mark(DATASET);
        }
    }

    private boolean isCompletedSnapshot(JsonNode payload) {
        JsonNode body = payloadBody(payload);
        String mode = body.path("mode").asString("").trim();
        if ("snapshot".equalsIgnoreCase(mode)
                || "replace".equalsIgnoreCase(mode)
                || "full".equalsIgnoreCase(mode)) {
            return true;
        }

        if (body.path("completed").asBoolean(false)) return true;

        // V2.14.9.42 이하 호환:
        // 완료 업로드는 scannedAt을 보내고, 실시간/부분 업로드는 detectedAt + scanProgress를 보낸다.
        return body.has("scannedAt")
                && !body.path("scannedAt").asString("").isBlank()
                && !body.path("scanProgress").isObject()
                && !body.has("detectedAt");
    }

    private void removeMissingFromConfirmedCells(Map<String, JsonNode> rows,
                                                 Set<String> incomingKeys,
                                                 JsonNode payload,
                                                 long serverId) {
        JsonNode progress = payloadBody(payload).path("scanProgress");
        if (!progress.isObject()) return;

        List<Double> scanXs = numericArray(progress.path("scanXs"));
        List<Double> scanYs = numericArray(progress.path("scanYs"));
        Set<String> confirmedCells = textSet(progress.path("confirmedScanCells"));

        if (scanXs.isEmpty() || scanYs.isEmpty() || confirmedCells.isEmpty()) return;

        rows.entrySet().removeIf(entry -> {
            JsonNode row = entry.getValue();
            if (rowServerId(row) != serverId) return false;

            // 같은 도둑 ID가 이번 요청에 있으면 이동한 것이므로 삭제하지 않고
            // 아래 UPSERT에서 새 좌표로 갱신한다.
            if (incomingKeys.contains(entry.getKey())) return false;

            Double x = finiteDouble(row.path("x"));
            Double y = finiteDouble(row.path("y"));
            if (x == null || y == null) return false;

            Double cellX = nearest(x, scanXs);
            Double cellY = nearest(y, scanYs);
            if (cellX == null || cellY == null) return false;

            return confirmedCells.contains(cellKey(cellX, cellY));
        });
    }

    private JsonNode payloadBody(JsonNode payload) {
        if (payload != null && payload.path("data").isObject()) {
            return payload.path("data");
        }
        return payload;
    }

    private List<Double> numericArray(JsonNode node) {
        List<Double> values = new ArrayList<>();
        if (node == null || !node.isArray()) return values;
        node.forEach(value -> {
            Double number = finiteDouble(value);
            if (number != null) values.add(number);
        });
        return values;
    }

    private Set<String> textSet(JsonNode node) {
        Set<String> values = new HashSet<>();
        if (node == null || !node.isArray()) return values;
        node.forEach(value -> {
            String text = value.asString("").trim();
            if (!text.isBlank()) values.add(normalizeCellKey(text));
        });
        return values;
    }

    private String normalizeCellKey(String value) {
        String[] parts = value.split(":", 2);
        if (parts.length != 2) return value;
        try {
            return cellKey(Double.parseDouble(parts[0]), Double.parseDouble(parts[1]));
        } catch (NumberFormatException ignored) {
            return value;
        }
    }

    private String cellKey(double x, double y) {
        return numberToken(x) + ":" + numberToken(y);
    }

    private String numberToken(double value) {
        if (Math.rint(value) == value) return Long.toString((long) value);
        return Double.toString(value);
    }

    private Double nearest(double value, List<Double> candidates) {
        if (candidates.isEmpty()) return null;
        double nearest = candidates.get(0);
        double distance = Math.abs(value - nearest);
        for (int i = 1; i < candidates.size(); i++) {
            double candidate = candidates.get(i);
            double nextDistance = Math.abs(value - candidate);
            if (nextDistance < distance) {
                nearest = candidate;
                distance = nextDistance;
            }
        }
        return nearest;
    }

    private Double finiteDouble(JsonNode node) {
        if (node == null || node.isNull()) return null;
        double value = node.asDouble(Double.NaN);
        return Double.isFinite(value) ? value : null;
    }

    private long rowServerId(JsonNode row) {
        JsonNode node = row == null ? null : row.path("serverId");
        return node == null ? 0 : node.asLong(0);
    }

    private JsonNode normalizeIncoming(JsonNode source, long serverId, Instant now) {
        JsonNode copy = source.deepCopy();
        if (copy instanceof ObjectNode object) {
            // 최상위 payload의 서버 ID를 기준으로 통일해 다른 서버 오염을 방지한다.
            object.put("serverId", serverId);
            if (readTimestamp(object) == null) {
                object.put("detectedAt", now.toString());
            }
        }
        return copy;
    }

    private Map<String, JsonNode> loadFresh(Instant now) throws IOException {
        Map<String, JsonNode> result = new LinkedHashMap<>();
        JsonNode current = storage.readData(PATH).orElse(null);
        if (current == null || !current.path("locations").isArray()) return result;

        Instant cutoff = now.minus(properties.getRetention().getThiefTtl());
        for (JsonNode row : current.path("locations")) {
            Instant timestamp = readTimestamp(row);
            if (timestamp == null || !timestamp.isBefore(cutoff)) {
                result.put(
                        JsonPayloads.thiefKey(row, row.path("serverId").asLong(0)),
                        row.deepCopy()
                );
            }
        }
        return result;
    }

    private Instant readTimestamp(JsonNode row) {
        for (String field : new String[]{
                "detectedAt", "foundAt", "lastSeenAt", "time"
        }) {
            String value = row.path(field).asString("");
            if (!value.isBlank()) {
                try {
                    return Instant.parse(value);
                } catch (Exception ignored) {
                    // 다음 후보 필드를 확인한다.
                }
            }
        }
        return null;
    }

    private void write(Map<String, JsonNode> rows, Instant now) throws IOException {
        ObjectNode root = objectMapper.createObjectNode();
        ArrayNode locations = root.put("version", 1)
                .put("updatedAt", now.toString())
                .put("count", rows.size())
                .putArray("locations");
        rows.values().forEach(locations::add);
        storage.writeData(PATH, root);
    }
}