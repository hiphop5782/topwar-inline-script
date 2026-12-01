package com.hacademy.datahub.service;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.AtomicJsonStorage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class FortCacheService {

    public static final String DATASET =
            "fort-cache";

    /**
     * 전체 서버의 빠른보상 앵커를 하나의 파일에 저장한다.
     *
     * data/
     * └─ fort-cache/
     *    └─ fort-cache.json
     */
    private static final String AGGREGATE_PATH =
            "fort-cache/fort-cache.json";

    /**
     * 현재 활성 길드 판정 기준.
     */
    private static final int MIN_ACTIVE_ALLIANCE_THRESHOLD =
            50;

    /**
     * 현재 클라이언트가 생성하는 캐시 버전.
     */
    private static final int CURRENT_VERSION =
            3;

    /**
     * V60 이후 정상적인 활성길드 중심좌표 캐시 source.
     */
    private static final String SOURCE_PREFIX =
            "full-active-alliance-center-";

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;
    private final DirtyRegistry dirtyRegistry;

    private final Logger log =
            LoggerFactory.getLogger(
                    FortCacheService.class
            );

    public FortCacheService(
            AtomicJsonStorage storage,
            ObjectMapper objectMapper,
            DirtyRegistry dirtyRegistry
    ) {
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.dirtyRegistry = dirtyRegistry;
    }

    /**
     * 특정 서버의 캐시를 교체한다.
     *
     * POST /api/v1/fort-cache/server
     *
     * 클라이언트는 서버 하나의 데이터만 보내지만
     * 실제 저장 파일은 전체 서버가 들어있는 aggregate 하나이다.
     *
     * 처리 순서:
     *
     * 1. 현재 전체 캐시 읽기
     * 2. 해당 serverId 데이터만 교체
     * 3. 전체 통계 재계산
     * 4. fort-cache.json 전체 저장
     *
     * synchronized를 사용하여 여러 조사기가 동시에
     * 다른 서버를 업로드할 때 read-modify-write 충돌을 막는다.
     */
    public synchronized int replaceServer(
            JsonNode payload
    ) throws IOException {

        if (payload == null ||
                !payload.isObject()) {

            throw new IllegalArgumentException(
                    "payload is required"
            );
        }

        long serverId =
                JsonPayloads.requiredServerId(
                        payload
                );

        if (serverId <= 0) {

            throw new IllegalArgumentException(
                    "Invalid serverId: "
                            + serverId
            );
        }

        JsonNode incomingForts =
                payload.path(
                        "forts"
                );

        if (!incomingForts.isArray()) {

            throw new IllegalArgumentException(
                    "forts must be an array"
            );
        }

        boolean activeAllianceFiltered =
                payload
                        .path(
                                "activeAllianceFiltered"
                        )
                        .asBoolean(false);

        int threshold =
                payload
                        .path(
                                "activeAllianceThreshold"
                        )
                        .asInt(0);

        int activeAllianceCount =
                payload
                        .path(
                                "activeAllianceCount"
                        )
                        .asInt(0);

        String source =
                payload
                        .path(
                                "source"
                        )
                        .asText("");

        int version =
                payload
                        .path(
                                "version"
                        )
                        .asInt(0);

        /*
         * 예전 pointType=13 전체 캐시가
         * 중앙 캐시로 들어오는 것을 방지한다.
         */
        if (!activeAllianceFiltered) {

            log.warn(
                    "Fort cache ignored: server={}, activeAllianceFiltered=false",
                    serverId
            );

            return 0;
        }

        /*
         * 활성길드 기준이 50명보다 낮은 캐시는 받지 않는다.
         */
        if (threshold <
                MIN_ACTIVE_ALLIANCE_THRESHOLD) {

            log.warn(
                    "Fort cache ignored: server={}, threshold={}",
                    serverId,
                    threshold
            );

            return 0;
        }

        /*
         * V58/V59 방식의 잘못된 캐시나
         * 알 수 없는 구형 포맷이 올라오는 것을 방지한다.
         */
        if (version > 0 &&
                version < CURRENT_VERSION) {

            log.warn(
                    "Old fort cache ignored: server={}, version={}",
                    serverId,
                    version
            );

            return 0;
        }

        /*
         * 현재 정상적인 캐시는
         * full-active-alliance-center-v3 형태이다.
         *
         * 향후 v4, v5 등으로 올릴 수 있으므로
         * 완전 일치가 아닌 prefix 검사로 한다.
         */
        if (!source.isBlank() &&
                !source.startsWith(
                        SOURCE_PREFIX
                )) {

            log.warn(
                    "Unsupported fort cache source ignored: server={}, source={}",
                    serverId,
                    source
            );

            return 0;
        }

        /*
         * 활성길드는 있는데 앵커가 하나도 없다면
         * 기존에 발생했던 잘못된 결과일 가능성이 높다.
         *
         * 이 데이터로 정상 중앙 캐시를 빈 배열로 덮지 않는다.
         *
         * 단,
         *
         * activeAllianceCount == 0
         *
         * 인 경우에는 정상적인 빈 캐시이므로 허용한다.
         */
        if (activeAllianceCount > 0 &&
                incomingForts.size() == 0) {

            log.warn(
                    "Invalid empty fort cache rejected: server={}, activeAllianceCount={}",
                    serverId,
                    activeAllianceCount
            );

            return 0;
        }

        Instant now =
                Instant.now();

        ObjectNode root =
                loadRoot();

        ObjectNode servers =
                getServers(
                        root
                );

        String serverKey =
                String.valueOf(
                        serverId
                );

        JsonNode previous =
                servers.get(
                        serverKey
                );

        /*
         * 이전에 저장된 데이터보다 과거 시점의 조사 결과가
         * 늦게 도착해서 최신 캐시를 덮지 않도록 한다.
         */
        Instant incomingScannedAt =
                parseInstant(
                        payload
                                .path(
                                        "scannedAt"
                                )
                                .asText("")
                );

        Instant previousScannedAt =
                previous == null
                        ? null
                        : parseInstant(
                                previous
                                        .path(
                                                "scannedAt"
                                        )
                                        .asText("")
                        );

        if (incomingScannedAt != null &&
                previousScannedAt != null &&
                incomingScannedAt.isBefore(
                        previousScannedAt
                )) {

            log.info(
                    "Older fort cache ignored: server={}, incoming={}, current={}",
                    serverId,
                    incomingScannedAt,
                    previousScannedAt
            );

            return 0;
        }

        ObjectNode normalized =
                normalizeServer(
                        serverId,
                        payload,
                        incomingForts,
                        now
                );

        servers.set(
                serverKey,
                normalized
        );

        rebuildSummary(
                root,
                servers,
                now
        );

        /*
         * AtomicJsonStorage를 사용하므로
         * 기존 프로젝트의 원자적 파일 저장 방식을 그대로 사용한다.
         */
        storage.writeData(
                AGGREGATE_PATH,
                root
        );

        dirtyRegistry.mark(
                DATASET
        );

        int anchorCount =
                normalized
                        .path(
                                "count"
                        )
                        .asInt(0);

        log.info(
                "Fort cache replaced: server={}, activeAlliances={}, anchors={}, threshold={}, source={}",
                serverId,
                activeAllianceCount,
                anchorCount,
                threshold,
                normalized.path("source")
                        .asText("")
        );

        return anchorCount;
    }

    /**
     * 전체 서버 캐시 조회.
     *
     * GET /api/v1/data/fort-cache
     */
    public synchronized JsonNode readAll()
            throws IOException {

        return loadRoot();
    }

    /**
     * 특정 서버의 캐시 조회.
     *
     * GET /api/v1/data/fort-cache?serverId=3223
     */
    public synchronized JsonNode readServer(
            long serverId
    ) throws IOException {

        if (serverId <= 0) {

            throw new IllegalArgumentException(
                    "Invalid serverId: "
                            + serverId
            );
        }

        ObjectNode root =
                loadRoot();

        JsonNode servers =
                root.path(
                        "servers"
                );

        if (!servers.isObject()) {

            return objectMapper
                    .createObjectNode();
        }

        JsonNode server =
                servers.get(
                        String.valueOf(
                                serverId
                        )
                );

        if (server == null ||
                !server.isObject()) {

            return objectMapper
                    .createObjectNode();
        }

        return server.deepCopy();
    }

    /**
     * 특정 서버가 현재 존재하는지 확인.
     */
    public synchronized boolean containsServer(
            long serverId
    ) throws IOException {

        if (serverId <= 0) {
            return false;
        }

        ObjectNode root =
                loadRoot();

        JsonNode servers =
                root.path(
                        "servers"
                );

        return servers.isObject()
                && servers.has(
                        String.valueOf(
                                serverId
                        )
                );
    }

    /**
     * 서버 하나의 incoming payload를
     * 저장용 포맷으로 정규화한다.
     */
    private ObjectNode normalizeServer(
            long serverId,
            JsonNode payload,
            JsonNode incomingForts,
            Instant now
    ) {

        ObjectNode result =
                objectMapper.createObjectNode();

        result.put(
                "version",
                CURRENT_VERSION
        );

        result.put(
                "serverId",
                serverId
        );

        result.put(
                "updatedAt",
                now.toString()
        );

        String scannedAt =
                payload
                        .path(
                                "scannedAt"
                        )
                        .asText("");

        result.put(
                "scannedAt",
                scannedAt.isBlank()
                        ? now.toString()
                        : scannedAt
        );

        result.put(
                "complete",
                payload
                        .path(
                                "complete"
                        )
                        .asBoolean(true)
        );

        result.put(
                "totalMoves",
                Math.max(
                        0,
                        payload
                                .path(
                                        "totalMoves"
                                )
                                .asInt(0)
                )
        );

        result.put(
                "failCount",
                Math.max(
                        0,
                        payload
                                .path(
                                        "failCount"
                                )
                                .asInt(0)
                )
        );

        result.put(
                "activeAllianceFiltered",
                true
        );

        int threshold =
                Math.max(
                        MIN_ACTIVE_ALLIANCE_THRESHOLD,
                        payload
                                .path(
                                        "activeAllianceThreshold"
                                )
                                .asInt(
                                        MIN_ACTIVE_ALLIANCE_THRESHOLD
                                )
                );

        result.put(
                "activeAllianceThreshold",
                threshold
        );

        int activeAllianceCount =
                Math.max(
                        0,
                        payload
                                .path(
                                        "activeAllianceCount"
                                )
                                .asInt(0)
                );

        result.put(
                "activeAllianceCount",
                activeAllianceCount
        );

        String source =
                payload
                        .path(
                                "source"
                        )
                        .asText("");

        if (source.isBlank()) {

            source =
                    "full-active-alliance-center-v3";
        }

        result.put(
                "source",
                source
        );

        /*
         * 앵커 중복 제거.
         *
         * 우선순위:
         * allianceId
         * → allianceTag
         * → x:y
         *
         * 정상적으로는 활성 길드 하나당 앵커 하나가 들어오는 것이 목표다.
         */
        Map<String, ObjectNode> unique =
                new LinkedHashMap<>();

        for (JsonNode sourceFort
                : incomingForts) {

            ObjectNode fort =
                    normalizeFort(
                            sourceFort,
                            serverId
                    );

            if (fort == null) {
                continue;
            }

            String key =
                    fortKey(
                            fort
                    );

            unique.put(
                    key,
                    fort
            );
        }

        List<ObjectNode> normalizedForts =
                new ArrayList<>(
                        unique.values()
                );

        /*
         * 응답이 항상 일정한 순서가 되도록 정렬한다.
         *
         * allianceTag → allianceId → y → x
         */
        normalizedForts.sort(
                Comparator
                        .comparing(
                                (ObjectNode row) ->
                                        row.path(
                                                "allianceTag"
                                        ).asText("")
                        )
                        .thenComparing(
                                row ->
                                        row.path(
                                                "allianceId"
                                        ).asText("")
                        )
                        .thenComparingDouble(
                                row ->
                                        row.path(
                                                "y"
                                        ).asDouble(0)
                        )
                        .thenComparingDouble(
                                row ->
                                        row.path(
                                                "x"
                                        ).asDouble(0)
                        )
        );

        ArrayNode forts =
                result.putArray(
                        "forts"
                );

        for (ObjectNode fort
                : normalizedForts) {

            forts.add(
                    fort
            );
        }

        result.put(
                "count",
                forts.size()
        );

        return result;
    }

    /**
     * 개별 앵커 정규화.
     *
     * 필요한 값만 저장하여
     * 클라이언트에서 전달한 불필요한 원본 객체가
     * 데이터 파일에 누적되지 않도록 한다.
     */
    private ObjectNode normalizeFort(
            JsonNode source,
            long serverId
    ) {

        if (source == null ||
                !source.isObject()) {

            return null;
        }

        double x =
                source
                        .path(
                                "x"
                        )
                        .asDouble(
                                Double.NaN
                        );

        double y =
                source
                        .path(
                                "y"
                        )
                        .asDouble(
                                Double.NaN
                        );

        if (!Double.isFinite(x) ||
                !Double.isFinite(y)) {

            return null;
        }

        ObjectNode result =
                objectMapper.createObjectNode();

        result.put(
                "serverId",
                serverId
        );

        result.put(
                "x",
                x
        );

        result.put(
                "y",
                y
        );

        copyText(
                source,
                result,
                "allianceId"
        );

        copyText(
                source,
                result,
                "allianceTag"
        );

        copyText(
                source,
                result,
                "allianceName"
        );

        int memberCount =
                Math.max(
                        0,
                        source
                                .path(
                                        "memberCount"
                                )
                                .asInt(0)
                );

        result.put(
                "memberCount",
                memberCount
        );

        int sampleMemberCount =
                Math.max(
                        0,
                        source
                                .path(
                                        "sampleMemberCount"
                                )
                                .asInt(0)
                );

        result.put(
                "sampleMemberCount",
                sampleMemberCount
        );

        String anchorType =
                source
                        .path(
                                "anchorType"
                        )
                        .asText("");

        result.put(
                "anchorType",
                anchorType.isBlank()
                        ? "active-alliance-member-center"
                        : anchorType
        );

        return result;
    }

    /**
     * 앵커 중복 판별 키.
     */
    private String fortKey(
            JsonNode fort
    ) {

        String allianceId =
                fort
                        .path(
                                "allianceId"
                        )
                        .asText("");

        if (!allianceId.isBlank()) {

            return "aid:"
                    + allianceId;
        }

        String allianceTag =
                fort
                        .path(
                                "allianceTag"
                        )
                        .asText("");

        if (!allianceTag.isBlank()) {

            return "tag:"
                    + allianceTag;
        }

        return "coord:"
                + fort.path("x")
                        .asText("")
                + ":"
                + fort.path("y")
                        .asText("");
    }

    /**
     * 전체 aggregate 파일 읽기.
     *
     * 파일이 없으면 빈 기본 구조를 생성한다.
     */
    private ObjectNode loadRoot()
            throws IOException {

        JsonNode stored =
                storage
                        .readData(
                                AGGREGATE_PATH
                        )
                        .orElse(null);

        if (stored instanceof ObjectNode object) {

            ObjectNode result =
                    object.deepCopy();

            if (!result
                    .path(
                            "servers"
                    )
                    .isObject()) {

                result.set(
                        "servers",
                        objectMapper
                                .createObjectNode()
                );
            }

            return result;
        }

        ObjectNode root =
                objectMapper.createObjectNode();

        root.put(
                "version",
                CURRENT_VERSION
        );

        root.put(
                "updatedAt",
                Instant.now()
                        .toString()
        );

        root.put(
                "serverCount",
                0
        );

        root.put(
                "anchorCount",
                0
        );

        root.set(
                "servers",
                objectMapper
                        .createObjectNode()
        );

        return root;
    }

    /**
     * root.servers를 ObjectNode로 반환한다.
     */
    private ObjectNode getServers(
            ObjectNode root
    ) {

        JsonNode value =
                root.get(
                        "servers"
                );

        if (value instanceof ObjectNode servers) {

            return servers;
        }

        ObjectNode servers =
                objectMapper
                        .createObjectNode();

        root.set(
                "servers",
                servers
        );

        return servers;
    }

    /**
     * serverId 교체 후 전체 통계를 다시 계산하고
     * 서버번호 순서대로 servers 객체를 재구성한다.
     */
    private void rebuildSummary(
            ObjectNode root,
            ObjectNode servers,
            Instant now
    ) {

        List<String> serverIds =
                new ArrayList<>();

        serverIds.addAll(
            servers.propertyNames()
        );

        /*
         * 숫자형 serverId는 숫자 기준으로 정렬한다.
         *
         * 혹시 잘못된 key가 들어있어도
         * 전체 저장이 실패하지 않도록 안전하게 비교한다.
         */
        serverIds.sort(
                (a, b) -> {

                    Long left =
                            parseLong(
                                    a
                            );

                    Long right =
                            parseLong(
                                    b
                            );

                    if (left != null &&
                            right != null) {

                        return Long.compare(
                                left,
                                right
                        );
                    }

                    if (left != null) {
                        return -1;
                    }

                    if (right != null) {
                        return 1;
                    }

                    return a.compareTo(
                            b
                    );
                }
        );

        ObjectNode sortedServers =
                objectMapper
                        .createObjectNode();

        int anchorCount =
                0;

        int validServerCount =
                0;

        for (String serverId
                : serverIds) {

            JsonNode row =
                    servers.get(
                            serverId
                    );

            if (row == null ||
                    !row.isObject()) {

                continue;
            }

            sortedServers.set(
                    serverId,
                    row
            );

            validServerCount++;

            anchorCount +=
                    Math.max(
                            0,
                            row
                                    .path(
                                            "count"
                                    )
                                    .asInt(0)
                    );
        }

        root.put(
                "version",
                CURRENT_VERSION
        );

        root.put(
                "updatedAt",
                now.toString()
        );

        root.put(
                "serverCount",
                validServerCount
        );

        root.put(
                "anchorCount",
                anchorCount
        );

        root.set(
                "servers",
                sortedServers
        );
    }

    /**
     * 문자열 필드를 null/blank 제외 후 복사.
     */
    private void copyText(
            JsonNode source,
            ObjectNode target,
            String field
    ) {

        JsonNode value =
                source.get(
                        field
                );

        if (value == null ||
                value.isNull()) {

            return;
        }

        String text =
                value.asText("");

        if (text.isBlank()) {
            return;
        }

        target.put(
                field,
                text.trim()
        );
    }

    /**
     * ISO-8601 timestamp 파싱.
     */
    private Instant parseInstant(
            String value
    ) {

        if (value == null ||
                value.isBlank()) {

            return null;
        }

        try {

            return Instant.parse(
                    value.trim()
            );

        } catch (Exception e) {

            return null;
        }
    }

    /**
     * 숫자형 서버 key 정렬용.
     */
    private Long parseLong(
            String value
    ) {

        try {

            return Long.parseLong(
                    value
            );

        } catch (Exception e) {

            return null;
        }
    }
}