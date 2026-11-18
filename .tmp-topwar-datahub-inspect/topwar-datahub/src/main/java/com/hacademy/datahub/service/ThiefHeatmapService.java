package com.hacademy.datahub.service;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.AtomicJsonStorage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * 모든 서버의 도둑 출현 좌표를 하나의 히트맵으로 누적한다.
 *
 * data/rewards/heatmap.json: 홈페이지에 게시하는 좌표별 횟수만 포함.
 * runtime/thief-heatmap-state.json: 중복 방지용 식별자 + 누적 좌표(비공개).
 *
 * 동일 서버/도둑 ID/좌표 조합은 한 번만 집계한다. 다른 서버의
 * 같은 좌표와 이동한 도둑의 새로운 좌표는 각각 한 번씩 집계된다.
 */
@Service
public class ThiefHeatmapService {

    public static final String DATASET = "thief-heatmap";

    private static final String PUBLIC_PATH = "rewards/heatmap.json";
    private static final String STATE_PATH = "thief-heatmap-state.json";
    private static final String THIEVES_PATH = "thieves/thieves.json";

    private static final Logger log =
            LoggerFactory.getLogger(ThiefHeatmapService.class);

    private final AtomicJsonStorage storage;
    private final ObjectMapper mapper;
    private final DirtyRegistry dirtyRegistry;

    public ThiefHeatmapService(
            AtomicJsonStorage storage,
            ObjectMapper mapper,
            DirtyRegistry dirtyRegistry
    ) {
        this.storage = storage;
        this.mapper = mapper;
        this.dirtyRegistry = dirtyRegistry;
    }

    /**
     * 수신된 좌표들을 서버 구분 없이 합산하고 GitHub 게시 예약을 등록한다.
     * 처음 실행할 때에는 기존 thieves.json에 남아 있는 좌표도 포함한다.
     *
     * @return 이번 호출에서 새롭게 누적한 (도둑 ID, 좌표) 조합 수
     */
    public synchronized int record(
            long serverId,
            Iterable<JsonNode> incoming,
            Instant now
    ) throws IOException {
        JsonNode savedState = storage.readRuntime(STATE_PATH).orElse(null);
        JsonNode publicData = storage.readData(PUBLIC_PATH).orElse(null);

        // 내부 상태만 분실하면 예전 출현을 정확히 중복 제거할 수 없다.
        // 이미 공개된 통계를 초기화하지 않도록 명시적으로 중단한다.
        if (savedState == null && publicData != null) {
            throw new IOException("Heatmap state is missing while public heatmap exists. "
                    + "Restore runtime/" + STATE_PATH + " from backup.");
        }

        Map<String, ObjectNode> points = new LinkedHashMap<>();
        Set<String> seenKeys = new LinkedHashSet<>();

        if (savedState != null) {
            if (!savedState.path("locations").isArray()
                    || !savedState.path("seenKeys").isArray()) {
                throw new IOException("Corrupted heatmap state: " + STATE_PATH);
            }

            for (JsonNode row : savedState.path("locations")) {
                Double x = coordinate(row.path("x"));
                Double y = coordinate(row.path("y"));
                if (x == null || y == null || row.path("count").asLong(0) < 1) {
                    throw new IOException("Invalid heatmap location in " + STATE_PATH);
                }
                if (!(row instanceof ObjectNode object)) {
                    throw new IOException("Invalid heatmap object in " + STATE_PATH);
                }
                points.put(pointKey(x, y), object.deepCopy());
            }

            for (JsonNode key : savedState.path("seenKeys")) {
                if (!key.isString()) {
                    throw new IOException("Invalid heatmap seenKey in " + STATE_PATH);
                }
                seenKeys.add(key.asString());
            }
        }

        int added = 0;

        if (savedState == null) {
            // 새 기능을 최초 배포할 때 로컬에 존재하는 도둑 좌표를 보존한다.
            JsonNode previous = storage.readData(THIEVES_PATH).orElse(null);
            if (previous != null && previous.path("locations").isArray()) {
                for (JsonNode row : previous.path("locations")) {
                    long existingServer = row.path("serverId").asLong(0);
                    if (existingServer > 0 && add(row, existingServer, points, seenKeys)) {
                        added++;
                    }
                }
            }
        }

        for (JsonNode row : incoming) {
            if (add(row, serverId, points, seenKeys)) {
                added++;
            }
        }

        String updatedAt = savedState == null
                ? now.toString()
                : savedState.path("updatedAt").asString("");

        if (added > 0 || savedState == null) {
            updatedAt = now.toString();
            // 개인 식별키를 포함하는 원본은 GitHub에 게시하지 않는다.
            ObjectNode state = createDocument(points, seenKeys.size(), updatedAt);
            ArrayNode keys = state.putArray("seenKeys");
            seenKeys.forEach(keys::add);
            storage.writeRuntime(STATE_PATH, state);
        }

        // 내부 상태 저장 후 공개 파일 저장에 실패해도 다음 업로드 때 복구한다.
        boolean publicOutdated = publicData == null
                || !updatedAt.equals(publicData.path("updatedAt").asString(""));

        if (added > 0 || savedState == null || publicOutdated) {
            ObjectNode publicDocument =
                    createDocument(points, seenKeys.size(), updatedAt);
            storage.writeData(PUBLIC_PATH, publicDocument);
            dirtyRegistry.mark(DATASET);
            log.info("Thief heatmap: added={}, total={}, coordinates={}",
                    added, seenKeys.size(), points.size());
        }

        return added;
    }

    private boolean add(
            JsonNode row,
            long serverId,
            Map<String, ObjectNode> points,
            Set<String> seenKeys
    ) {
        if (row == null || !row.isObject()) return false;

        Double x = coordinate(row.path("x"));
        Double y = coordinate(row.path("y"));
        if (x == null || y == null) return false;

        String coordinateKey = pointKey(x, y);
        String seenKey = JsonPayloads.thiefKey(row, serverId)
                + ":at:" + coordinateKey;

        if (!seenKeys.add(seenKey)) return false;

        ObjectNode point = points.get(coordinateKey);
        if (point == null) {
            point = mapper.createObjectNode();
            putCoordinate(point, "x", x);
            putCoordinate(point, "y", y);
            point.put("count", 1L);
            points.put(coordinateKey, point);
        } else {
            point.put("count", point.path("count").asLong(0) + 1);
        }
        return true;
    }

    private ObjectNode createDocument(
            Map<String, ObjectNode> points,
            int totalEvents,
            String updatedAt
    ) {
        ObjectNode root = mapper.createObjectNode();
        root.put("version", 1);
        root.put("updatedAt", updatedAt);
        root.put("totalEvents", totalEvents);
        root.put("coordinateCount", points.size());

        ArrayNode locations = root.putArray("locations");
        points.values().forEach(locations::add);
        return root;
    }

    private Double coordinate(JsonNode node) {
        if (node == null || node.isNull()) return null;
        double value = node.asDouble(Double.NaN);
        return Double.isFinite(value) && value >= 0 ? value : null;
    }

    private String pointKey(double x, double y) {
        return token(x) + ":" + token(y);
    }

    private String token(double value) {
        return BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }

    private void putCoordinate(ObjectNode point, String field, double value) {
        if (Math.rint(value) == value && value <= Long.MAX_VALUE) {
            point.put(field, (long) value);
        } else {
            point.put(field, value);
        }
    }
}