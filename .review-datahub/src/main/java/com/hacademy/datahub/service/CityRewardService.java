package com.hacademy.datahub.service;

import java.io.IOException;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.AtomicJsonStorage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class CityRewardService {

    public static final String DATASET = "city-rewards";

    private static final String AGGREGATE_PATH =
            "rewards/city-rewards.json";

    private static final String SERVER_PATH_PREFIX =
            "rewards/servers/";

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;
    private final DirtyRegistry dirtyRegistry;
    private final DataHubProperties properties;

    private final Logger log =
            LoggerFactory.getLogger(CityRewardService.class);

    public CityRewardService(
            AtomicJsonStorage storage,
            ObjectMapper objectMapper,
            DirtyRegistry dirtyRegistry,
            DataHubProperties properties
    ) {
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.dirtyRegistry = dirtyRegistry;
        this.properties = properties;
    }

    /**
     * Controller 호환을 위해 메서드명은 replaceServer 그대로 유지한다.
     *
     * 기존 데이터와 새 조사 결과를 병합한다.
     * 조사 결과에 없다는 이유로 기존 보상을 삭제하지 않는다.
     *
     * 같은 보상의 시간 처리:
     * - cityRewardSeenAt: 가장 이른 발견시각
     * - foundAt: cityRewardSeenAt과 동일
     * - lastSeenAt: 백엔드가 마지막으로 수신한 시각
     *
     * 나머지 정보는 최신 payload로 갱신한다.
     */
    public synchronized int replaceServer(
            JsonNode payload
    ) throws IOException {

        long serverId =
                JsonPayloads.requiredServerId(payload);

        JsonNode incoming =
                JsonPayloads.requiredLocations(payload);

        Instant now = Instant.now();

        Map<Long, List<JsonNode>> byServer =
                loadFreshByServer(now);

        Map<String, JsonNode> merged =
                new LinkedHashMap<>();

        List<JsonNode> existing =
                byServer.getOrDefault(serverId, List.of());

        for (JsonNode row : existing) {
            if (!isFreshReward(row, now)) {
                continue;
            }

            merged.put(
                    rewardKey(row, serverId),
                    row.deepCopy()
            );
        }

        int received = 0;
        int added = 0;
        int updated = 0;
        int skippedExpired = 0;

        for (JsonNode source : incoming) {
            received++;

            JsonNode row =
                    normalizeIncoming(source, serverId, now);

            if (!isFreshReward(row, now)) {
                skippedExpired++;
                continue;
            }

            String key =
                    rewardKey(row, serverId);

            JsonNode previous =
                    merged.get(key);

            if (previous != null) {
                updated++;
            } else {
                added++;
            }

            preserveFirstSeenAt(
                    row,
                    previous,
                    now
            );

            merged.put(key, row);
        }

        List<JsonNode> rows =
                new ArrayList<>(merged.values());

        byServer.put(serverId, rows);

        writeServerFile(serverId, rows, now);
        writeAggregate(byServer, now);

        dirtyRegistry.mark(DATASET);

        log.info(
                "City reward merged: server={}, received={}, added={}, updated={}, expiredSkipped={}, total={}",
                serverId,
                received,
                added,
                updated,
                skippedExpired,
                rows.size()
        );

        return added;
    }

    /**
     * 최초 발견시각을 보존한다.
     *
     * 여러 조사기가 동일 보상을 보내더라도 더 늦은 발견시각으로
     * 덮어쓰지 않는다. 더 이른 발견 기록이 도착하면 반영한다.
     */
    private void preserveFirstSeenAt(
            JsonNode row,
            JsonNode previous,
            Instant now
    ) {
        if (!(row instanceof ObjectNode object)) {
            return;
        }

        Instant previousFirst =
                readFirstSeenAt(previous);

        Instant incomingFirst =
                readFirstSeenAt(row);

        Instant firstSeen =
                earlier(previousFirst, incomingFirst);

        if (firstSeen == null) {
            firstSeen = now;
        }

        object.put(
                "cityRewardSeenAt",
                firstSeen.toString()
        );

        object.put(
                "foundAt",
                firstSeen.toString()
        );

        object.put(
                "lastSeenAt",
                now.toString()
        );
    }

    /**
     * 최초 발견시각 후보만 읽는다.
     * 최근 확인시각인 lastSeenAt은 포함하지 않는다.
     */
    private Instant readFirstSeenAt(
            JsonNode row
    ) {
        if (row == null) {
            return null;
        }

        Instant earliest = null;

        for (String field : new String[] {
                "cityRewardSeenAt",
                "foundAt"
        }) {
            earliest = earlier(
                    earliest,
                    readInstant(row, field)
            );
        }

        return earliest;
    }

    private Instant earlier(
            Instant first,
            Instant second
    ) {
        if (first == null) {
            return second;
        }

        if (second == null) {
            return first;
        }

        return second.isBefore(first)
                ? second
                : first;
    }

    private Instant readInstant(
            JsonNode row,
            String field
    ) {
        if (row == null) {
            return null;
        }

        String value =
                row.path(field).asText("");

        if (value.isBlank()) {
            return null;
        }

        try {
            return Instant.parse(value);
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    /**
     * 만료 보상을 주기적으로 제거한다.
     *
     * endTimeMilli가 있으면 실제 만료시각을 사용한다.
     * 없는 구형 데이터는 retention TTL로 정리한다.
     */
    @Scheduled(
            fixedDelayString =
                    "${topwar.retention.cleanup-interval:60000}"
    )
    public synchronized void removeExpired() throws IOException {

        JsonNode current =
                storage.readData(AGGREGATE_PATH)
                        .orElse(null);

        if (current == null ||
                !current.path("locations").isArray()) {
            return;
        }

        Instant now = Instant.now();

        Map<Long, List<JsonNode>> before =
                loadAllByServer(current);

        Map<Long, List<JsonNode>> after =
                filterFresh(before, now);

        int previousCount =
                countRows(before);

        int currentCount =
                countRows(after);

        if (previousCount == currentCount) {
            return;
        }

        writeAggregate(after, now);

        synchronizeServerFiles(
                before.keySet(),
                after,
                now
        );

        dirtyRegistry.mark(DATASET);

        log.info(
                "Expired city rewards removed: before={}, after={}, removed={}",
                previousCount,
                currentCount,
                previousCount - currentCount
        );
    }

    /**
     * 수신 payload를 저장용 형식으로 보정한다.
     *
     * 최초 발견시각이 없으면 기존 호환 시각을 사용하고,
     * 그마저 없으면 백엔드 수신 시각을 사용한다.
     */
    private JsonNode normalizeIncoming(
            JsonNode source,
            long serverId,
            Instant now
    ) {
        JsonNode copy =
                source.deepCopy();

        if (copy instanceof ObjectNode object) {
            if (object.path("serverId").asLong(0) <= 0) {
                object.put("serverId", serverId);
            }

            Instant firstSeen =
                    readFirstSeenAt(object);

            if (firstSeen == null) {
                firstSeen = readTimestamp(object);
            }

            if (firstSeen == null) {
                firstSeen = now;
            }

            object.put(
                    "cityRewardSeenAt",
                    firstSeen.toString()
            );

            object.put(
                    "foundAt",
                    firstSeen.toString()
            );
        }

        return copy;
    }

    /**
     * 현재 aggregate에서 유효한 보상만 서버별로 불러온다.
     */
    private Map<Long, List<JsonNode>> loadFreshByServer(
            Instant now
    ) throws IOException {

        JsonNode aggregate =
                storage.readData(AGGREGATE_PATH)
                        .orElse(null);

        if (aggregate == null ||
                !aggregate.path("locations").isArray()) {
            return new LinkedHashMap<>();
        }

        return filterFresh(
                loadAllByServer(aggregate),
                now
        );
    }

    /**
     * aggregate locations를 serverId별로 분리한다.
     */
    private Map<Long, List<JsonNode>> loadAllByServer(
            JsonNode aggregate
    ) {
        Map<Long, List<JsonNode>> result =
                new LinkedHashMap<>();

        for (JsonNode row : aggregate.path("locations")) {
            long serverId =
                    row.path("serverId").asLong(0);

            if (serverId <= 0) {
                continue;
            }

            result.computeIfAbsent(
                    serverId,
                    ignored -> new ArrayList<>()
            ).add(row.deepCopy());
        }

        return result;
    }

    /**
     * 서버별로 아직 유효한 보상만 남긴다.
     */
    private Map<Long, List<JsonNode>> filterFresh(
            Map<Long, List<JsonNode>> source,
            Instant now
    ) {
        Map<Long, List<JsonNode>> result =
                new LinkedHashMap<>();

        source.entrySet()
                .stream()
                .sorted(Map.Entry.comparingByKey())
                .forEach(entry -> {
                    List<JsonNode> fresh =
                            entry.getValue()
                                    .stream()
                                    .filter(row ->
                                            isFreshReward(row, now)
                                    )
                                    .map(JsonNode::deepCopy)
                                    .toList();

                    if (!fresh.isEmpty()) {
                        result.put(
                                entry.getKey(),
                                new ArrayList<>(fresh)
                        );
                    }
                });

        return result;
    }

    /**
     * 보상 유효성 판정.
     *
     * 1순위: 실제 보상 만료시각
     * 2순위: 구형 데이터의 관측시각과 retention TTL
     */
    private boolean isFreshReward(
            JsonNode row,
            Instant now
    ) {
        long endTimeMilli =
                readRewardEndTimeMilli(row);

        if (endTimeMilli > 0) {
            return endTimeMilli > now.toEpochMilli();
        }

        Instant timestamp =
                readTimestamp(row);

        if (timestamp == null) {
            return false;
        }

        Instant cutoff =
                now.minus(
                        properties
                                .getRetention()
                                .getCityRewardTtl()
                );

        return !timestamp.isBefore(cutoff);
    }

    /**
     * 실제 보상 만료시각.
     * 구형 최상위 endTimeMilli도 지원한다.
     */
    private long readRewardEndTimeMilli(
            JsonNode row
    ) {
        long nested =
                row.path("cityReward")
                        .path("endTimeMilli")
                        .asLong(0);

        if (nested > 0) {
            return nested;
        }

        return row.path("endTimeMilli")
                .asLong(0);
    }

    /**
     * 구형 데이터의 retention 및 정규화용 호환 시각.
     */
    private Instant readTimestamp(
            JsonNode row
    ) {
        for (String field : new String[] {
                "cityRewardSeenAt",
                "lastSeenAt",
                "detectedAt",
                "foundAt",
                "time"
        }) {
            Instant timestamp =
                    readInstant(row, field);

            if (timestamp != null) {
                return timestamp;
            }
        }

        return null;
    }

    /**
     * 동일 보상 판별용 key.
     *
     * 1. serverId + instanceId
     * 2. serverId + uid + endTimeMilli
     * 3. serverId + 좌표 + endTimeMilli
     * 4. serverId + 좌표
     */
    private String rewardKey(
            JsonNode row,
            long fallbackServerId
    ) {
        long serverId =
                row.path("serverId")
                        .asLong(fallbackServerId);

        JsonNode reward =
                row.path("cityReward");

        String instanceId =
                reward.path("instanceId")
                        .asText("");

        if (!instanceId.isBlank()) {
            return serverId
                    + ":instance:"
                    + instanceId;
        }

        String uid =
                row.path("uid").asText("");

        long endTimeMilli =
                readRewardEndTimeMilli(row);

        if (!uid.isBlank() && endTimeMilli > 0) {
            return serverId
                    + ":uid:"
                    + uid
                    + ":end:"
                    + endTimeMilli;
        }

        long x = row.path("x").asLong(-1);
        long y = row.path("y").asLong(-1);

        if (endTimeMilli > 0) {
            return serverId
                    + ":coord:"
                    + x
                    + ":"
                    + y
                    + ":end:"
                    + endTimeMilli;
        }

        return serverId
                + ":coord:"
                + x
                + ":"
                + y;
    }

    /**
     * 전체 aggregate 파일 저장.
     */
    private void writeAggregate(
            Map<Long, List<JsonNode>> byServer,
            Instant now
    ) throws IOException {

        ObjectNode aggregate =
                objectMapper.createObjectNode();

        ArrayNode locations =
                aggregate
                        .put("version", 3)
                        .put("updatedAt", now.toString())
                        .put("count", countRows(byServer))
                        .putArray("locations");

        byServer.entrySet()
                .stream()
                .sorted(Map.Entry.comparingByKey())
                .forEach(entry ->
                        entry.getValue()
                                .forEach(locations::add)
                );

        storage.writeData(
                AGGREGATE_PATH,
                aggregate
        );
    }

    /**
     * 만료 정리 후 서버별 파일을 aggregate와 동기화한다.
     */
    private void synchronizeServerFiles(
            Set<Long> previousServerIds,
            Map<Long, List<JsonNode>> current,
            Instant now
    ) throws IOException {

        Set<Long> allServerIds =
                new LinkedHashSet<>(previousServerIds);

        allServerIds.addAll(current.keySet());

        for (Long serverId : allServerIds) {
            writeServerFile(
                    serverId,
                    current.getOrDefault(
                            serverId,
                            List.of()
                    ),
                    now
            );
        }
    }

    /**
     * 서버별 보상 파일 저장.
     */
    private void writeServerFile(
            long serverId,
            List<JsonNode> rows,
            Instant now
    ) throws IOException {

        ObjectNode root =
                objectMapper.createObjectNode();

        ArrayNode locations =
                root
                        .put("version", 3)
                        .put("serverId", serverId)
                        .put("updatedAt", now.toString())
                        .put("count", rows.size())
                        .putArray("locations");

        rows.forEach(locations::add);

        storage.writeData(
                SERVER_PATH_PREFIX + serverId + ".json",
                root
        );
    }

    private int countRows(
            Map<Long, List<JsonNode>> byServer
    ) {
        return byServer.values()
                .stream()
                .mapToInt(List::size)
                .sum();
    }
}