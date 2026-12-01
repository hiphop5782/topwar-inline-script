package com.hacademy.datahub.service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.storage.StorageLayout;

import jakarta.annotation.PostConstruct;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
public class UnifiedPlayerService {

    private static final Logger log =
            LoggerFactory.getLogger(UnifiedPlayerService.class);

    private static final String INDEX_PATH =
            "unified/player-index.json";

    private static final String TOP100_PLAYER_PATH =
            "database-output/power/playerData.json";

    private final AtomicJsonStorage storage;
    private final StorageLayout layout;
    private final ObjectMapper objectMapper;
    private final MovementHistoryService movementHistory;

    private ObjectNode index;
    private ObjectNode users;

    public UnifiedPlayerService(
            AtomicJsonStorage storage,
            StorageLayout layout,
            ObjectMapper objectMapper,
            MovementHistoryService movementHistory
    ) {
        this.storage = storage;
        this.layout = layout;
        this.objectMapper = objectMapper;
        this.movementHistory = movementHistory;
    }

    @PostConstruct
    public synchronized void load() throws IOException {

        JsonNode saved =
                storage.readData(INDEX_PATH).orElse(null);

        if (saved != null && saved.isObject()) {

            index = (ObjectNode) saved.deepCopy();

            JsonNode savedUsers =
                    index.path("users");

            users = savedUsers.isObject()
                    ? (ObjectNode) savedUsers.deepCopy()
                    : objectMapper.createObjectNode();

            index.set("users", users);

            return;
        }

        index = objectMapper.createObjectNode();

        index.put("version", 1);
        index.put(
                "createdAt",
                Instant.now().toString()
        );

        users =
                objectMapper.createObjectNode();

        index.set("users", users);

        // 이미 DataHub에 Top100 결과가 존재하는 상태에서
        // 기능을 처음 배포해도 현재 playerData를 초기값으로 사용한다.
        bootstrapFromCurrentTop100();

        persist();
    }

    /**
     * Top100 한 사이클이 끝난 뒤 현재 Top100 내용을 UID 인덱스에 반영한다.
     *
     * 중요:
     * 이번 Top100에서 보이지 않는 UID는 삭제하지 않는다.
     *
     * 따라서 과거 Top100에서 3223에 있던 유저가
     * 이후 Top100에서 사라졌어도,
     * Map에서 4495에 발견되면 이동 추적이 가능하다.
     */
    public synchronized Top100UpdateResult updateTop100Snapshot(
            JsonNode playerData,
            Instant observedAt
    ) throws IOException {

        JsonNode rows =
                playerRows(playerData);

        if (!rows.isArray()) {
            return new Top100UpdateResult(
                    0,
                    0
            );
        }

        int accepted = 0;
        int created = 0;

        for (JsonNode player : rows) {

            ObjectNode observation =
                    compactObservation(
                            player,
                            0,
                            "TOP100",
                            observedAt
                    );

            String uid =
                    text(
                            observation,
                            "uid"
                    );

            long serverId =
                    number(
                            observation,
                            "serverId",
                            0
                    );

            if (uid == null
                    || serverId <= 0) {
                continue;
            }

            ObjectNode state =
                    userState(
                            uid,
                            true
                    );

            boolean newUser =
                    !state.path("top100")
                            .isObject();

            // source별 최신정보
            state.set(
                    "top100",
                    observation
            );

            JsonNode current =
                    state.path("current");

            String currentSource =
                    text(
                            current,
                            "source"
                    );

            long currentServer =
                    number(
                            current,
                            "serverId",
                            0
                    );

            /*
             * Map으로 실제 기지가 확인된 경우
             * Top100 랭킹정보가 다른 서버라고 해서
             * 즉시 현재 서버를 되돌리지 않는다.
             *
             * TOP100은 ranking 반영 지연이 있을 수 있기 때문이다.
             */
            if (!current.isObject()
                    || currentServer <= 0
                    || "TOP100".equals(
                            currentSource
                    )) {

                state.set(
                        "current",
                        observation.deepCopy()
                );
            }
            else if (
                    currentServer == serverId
            ) {

                state.put(
                        "lastCrossSourceAgreementAt",
                        observedAt.toString()
                );
            }
            else {

                // Map과 Top100이 충돌하는 경우 후보로만 보존
                state.set(
                        "top100Candidate",
                        observation.deepCopy()
                );
            }

            state.put(
                    "updatedAt",
                    observedAt.toString()
            );

            accepted++;

            if (newUser) {
                created++;
            }
        }

        if (accepted > 0) {
            persist();
        }

        return new Top100UpdateResult(
                accepted,
                created
        );
    }

    /**
     * Map 조사결과와 기존 통합정보를 비교한다.
     *
     * TOP100 3223
     *      ↓
     * MAP 4495
     *
     * => 3223 -> 4495 이동 생성
     */
    public synchronized MapMergeResult mergeMapSurvey(
            JsonNode payload
    ) throws IOException {

        long fallbackServerId =
                JsonPayloads.requiredServerId(
                        payload
                );

        Instant observedAt =
                parseInstant(
                        payload.path("exportedAt")
                                .asText(""),
                        Instant.now()
                );

        JsonNode players =
                payload.path("players");

        if (!players.isArray()) {

            return new MapMergeResult(
                    0,
                    0,
                    0,
                    0
            );
        }

        List<ObjectNode> movements =
                new ArrayList<>();

        int accepted = 0;
        int crossSource = 0;

        for (JsonNode player : players) {

            ObjectNode mapObservation =
                    compactObservation(
                            player,
                            fallbackServerId,
                            "MAP",
                            observedAt
                    );

            String uid =
                    text(
                            mapObservation,
                            "uid"
                    );

            long mapServer =
                    number(
                            mapObservation,
                            "serverId",
                            0
                    );

            if (uid == null
                    || mapServer <= 0) {
                continue;
            }

            ObjectNode state =
                    userState(
                            uid,
                            true
                    );

            JsonNode current =
                    state.path("current");

            JsonNode top100 =
                    state.path("top100");

            /*
             * current가 있으면 current 우선.
             * 아직 current가 없다면 마지막 Top100 정보 사용.
             */
            JsonNode baseline =
                    current.isObject()
                            && number(
                                    current,
                                    "serverId",
                                    0
                            ) > 0
                            ? current
                            : top100;

            long beforeServer =
                    number(
                            baseline,
                            "serverId",
                            0
                    );

            String beforeSource =
                    text(
                            baseline,
                            "source"
                    );

            Instant beforeAt =
                    parseInstant(
                            text(
                                    baseline,
                                    "observedAt"
                            ),
                            Instant.EPOCH
                    );

            /*
             * 실제 서버가 다르고
             * 이번 Map 관측이 더 최신일 때만 이동 판정
             */
            if (
                    beforeServer > 0
                            && beforeServer
                            != mapServer
                            && !observedAt
                            .isBefore(
                                    beforeAt
                            )
            ) {

                ObjectNode movement =
                        movementRow(
                                uid,
                                baseline,
                                mapObservation,
                                observedAt
                        );

                movements.add(
                        movement
                );

                if ("TOP100".equals(
                        beforeSource
                )) {
                    crossSource++;
                }
            }

            /*
             * Map 자체 최신정보
             */
            JsonNode previousMap =
                    state.path("map");

            Instant previousMapAt =
                    parseInstant(
                            text(
                                    previousMap,
                                    "observedAt"
                            ),
                            Instant.EPOCH
                    );

            if (!previousMap.isObject()
                    || !observedAt.isBefore(
                            previousMapAt
                    )) {

                state.set(
                        "map",
                        mapObservation
                );
            }

            /*
             * 실제 Map 관측값을 current로 사용
             */
            if (
                    !current.isObject()
                            || !observedAt
                            .isBefore(
                                    parseInstant(
                                            text(
                                                    current,
                                                    "observedAt"
                                            ),
                                            Instant.EPOCH
                                    )
                            )
            ) {

                state.set(
                        "current",
                        mapObservation.deepCopy()
                );
            }

            /*
             * Top100에서 이미 후보로 잡힌 서버와
             * Map 실제 관측 서버가 일치하면 후보 제거
             */
            JsonNode candidate =
                    state.path(
                            "top100Candidate"
                    );

            if (
                    candidate.isObject()
                            && number(
                                    candidate,
                                    "serverId",
                                    0
                            ) == mapServer
            ) {

                state.remove(
                        "top100Candidate"
                );
            }

            state.put(
                    "updatedAt",
                    observedAt.toString()
            );

            accepted++;
        }

        /*
         * 이동 저장을 먼저 처리한다.
         *
         * 만약 이동 저장에 실패한다면
         * current를 아직 저장하지 않으므로
         * 다음 Map 조사에서 다시 판정 가능하다.
         */
        MovementHistoryService.MergeResult movementResult =
                movementHistory.merge(
                        movements
                );

        if (accepted > 0) {
            persist();
        }

        return new MapMergeResult(
                accepted,
                movements.size(),
                crossSource,
                movementResult.addedCount()
        );
    }

    /**
     * 서비스/프론트에서 UID 기준 통합정보 조회
     */
    public synchronized Optional<JsonNode> findPlayer(
            String uid
    ) {

        if (uid == null
                || uid.isBlank()) {
            return Optional.empty();
        }

        JsonNode player =
                users.path(
                        uid.trim()
                );

        return player.isObject()
                ? Optional.of(
                        player.deepCopy()
                )
                : Optional.empty();
    }

    private void bootstrapFromCurrentTop100()
            throws IOException {

        JsonNode current =
                storage.readData(
                        TOP100_PLAYER_PATH
                ).orElse(null);

        if (current == null) {
            return;
        }

        Instant observedAt =
                Instant.now();

        Path file =
                layout.data()
                        .resolve(
                                TOP100_PLAYER_PATH
                        )
                        .normalize();

        if (Files.isRegularFile(file)) {

            try {

                observedAt =
                        Files
                                .getLastModifiedTime(
                                        file
                                )
                                .toInstant();

            }
            catch (IOException ignored) {
            }
        }

        updateTop100Snapshot(
                current,
                observedAt
        );

        log.info(
                "Unified player index bootstrapped: users={}",
                users.size()
        );
    }

    private ObjectNode userState(
            String uid,
            boolean create
    ) {

        JsonNode existing =
                users.get(uid);

        if (existing != null
                && existing.isObject()) {

            return (ObjectNode) existing;
        }

        if (!create) {
            return null;
        }

        ObjectNode state =
                objectMapper
                        .createObjectNode();

        state.put(
                "uid",
                uid
        );

        users.set(
                uid,
                state
        );

        return state;
    }

    private JsonNode playerRows(
            JsonNode data
    ) {

        if (data == null) {
            return objectMapper
                    .createArrayNode();
        }

        if (data.isArray()) {
            return data;
        }

        if (data.path("playerList")
                .isArray()) {

            return data.path(
                    "playerList"
            );
        }

        if (data.path("players")
                .isArray()) {

            return data.path(
                    "players"
            );
        }

        return objectMapper
                .createArrayNode();
    }

    private ObjectNode compactObservation(
            JsonNode player,
            long fallbackServerId,
            String source,
            Instant observedAt
    ) {

        ObjectNode result =
                objectMapper
                        .createObjectNode();

        putText(
                result,
                "uid",
                firstText(
                        player,
                        "uid",
                        "pid",
                        "userId",
                        "playerId",
                        "roleId",
                        "id"
                )
        );

        putText(
                result,
                "nickname",
                firstText(
                        player,
                        "nickname",
                        "nickName",
                        "userName",
                        "username",
                        "name"
                )
        );

        long serverId =
                firstLong(
                        player,
                        "server",
                        "serverNumber",
                        "serverId",
                        "worldId"
                );

        if (serverId <= 0) {
            serverId =
                    fallbackServerId;
        }

        if (serverId > 0) {
            result.put(
                    "serverId",
                    serverId
            );
        }

        putLongIfPresent(
                result,
                "rank",
                firstLong(
                        player,
                        "rank"
                )
        );

        putLongIfPresent(
                result,
                "score",
                firstLong(
                        player,
                        "score",
                        "cp",
                        "power"
                )
        );

        putLongIfPresent(
                result,
                "level",
                firstLong(
                        player,
                        "level",
                        "lv"
                )
        );

        putText(
                result,
                "allianceId",
                firstText(
                        player,
                        "allianceId",
                        "aid",
                        "guildId"
                )
        );

        putText(
                result,
                "allianceTag",
                firstText(
                        player,
                        "allianceTag",
                        "tag",
                        "a_tag"
                )
        );

        putText(
                result,
                "allianceName",
                firstText(
                        player,
                        "allianceName",
                        "guildName"
                )
        );

        putLongIfPresent(
                result,
                "x",
                firstLong(
                        player,
                        "x",
                        "posX"
                )
        );

        putLongIfPresent(
                result,
                "y",
                firstLong(
                        player,
                        "y",
                        "posY"
                )
        );

        result.put(
                "source",
                source
        );

        result.put(
                "observedAt",
                observedAt.toString()
        );

        return result;
    }

    private ObjectNode movementRow(
            String uid,
            JsonNode from,
            ObjectNode to,
            Instant detectedAt
    ) {

        ObjectNode row =
                objectMapper
                        .createObjectNode();

        long fromServer =
                number(
                        from,
                        "serverId",
                        0
                );

        long toServer =
                number(
                        to,
                        "serverId",
                        0
                );

        String fromSource =
                firstNonBlank(
                        text(
                                from,
                                "source"
                        ),
                        "UNKNOWN"
                );

        String toSource =
                firstNonBlank(
                        text(
                                to,
                                "source"
                        ),
                        "MAP"
                );

        row.put(
                "detectedAt",
                detectedAt.toString()
        );

        row.put(
                "uid",
                uid
        );

        String nickname =
                firstNonBlank(
                        text(
                                to,
                                "nickname"
                        ),
                        text(
                                from,
                                "nickname"
                        )
                );

        if (nickname == null) {
            row.putNull(
                    "nickname"
            );
        }
        else {
            row.put(
                    "nickname",
                    nickname
            );
        }

        row.put(
                "fromServer",
                fromServer
        );

        row.put(
                "toServer",
                toServer
        );

        row.put(
                "source",
                fromSource.equals(toSource)
                        ? toSource
                        : "CROSS_SOURCE"
        );

        row.put(
                "fromSource",
                fromSource
        );

        row.put(
                "toSource",
                toSource
        );

        row.put(
                "status",
                "MAP".equals(toSource)
                        ? "CONFIRMED"
                        : "DETECTED"
        );

        row.put(
                "detectedByTop100",
                "TOP100".equals(fromSource)
                        || "TOP100".equals(
                                toSource
                        )
        );

        row.put(
                "detectedByMap",
                "MAP".equals(fromSource)
                        || "MAP".equals(
                                toSource
                        )
        );

        row.set(
                "from",
                from.deepCopy()
        );

        row.set(
                "to",
                to.deepCopy()
        );

        return row;
    }

    private void persist()
            throws IOException {

        index.put(
                "version",
                1
        );

        index.put(
                "updatedAt",
                Instant.now()
                        .toString()
        );

        index.put(
                "userCount",
                users.size()
        );

        index.set(
                "users",
                users
        );

        storage.writeData(
                INDEX_PATH,
                index
        );
    }

    private String firstText(
            JsonNode node,
            String... fields
    ) {

        for (String field : fields) {

            JsonNode value =
                    node.get(field);

            if (value == null
                    || value.isNull()) {
                continue;
            }

            String text =
                    value.isString()
                            ? value.stringValue()
                            : value.asText("");

            if (text != null
                    && !text.trim()
                    .isEmpty()) {

                return text.trim();
            }
        }

        return null;
    }

    private long firstLong(
            JsonNode node,
            String... fields
    ) {

        for (String field : fields) {

            JsonNode value =
                    node.get(field);

            if (value == null
                    || value.isNull()) {
                continue;
            }

            if (value.isNumber()) {
                return value.longValue();
            }

            try {
                return Long.parseLong(
                        value.asText("")
                );
            }
            catch (Exception ignored) {
            }
        }

        return 0;
    }

    private String text(
            JsonNode node,
            String field
    ) {

        if (node == null
                || !node.isObject()) {
            return null;
        }

        JsonNode value =
                node.get(field);

        if (value == null
                || value.isNull()) {
            return null;
        }

        String result =
                value.isString()
                        ? value.stringValue()
                        : value.asText("");

        return result == null
                || result.trim().isEmpty()
                ? null
                : result.trim();
    }

    private long number(
            JsonNode node,
            String field,
            long defaultValue
    ) {

        if (node == null
                || !node.isObject()) {
            return defaultValue;
        }

        JsonNode value =
                node.get(field);

        if (value == null
                || value.isNull()) {
            return defaultValue;
        }

        if (value.isNumber()) {
            return value.longValue();
        }

        try {

            return Long.parseLong(
                    value.asText("")
            );

        }
        catch (Exception ignored) {

            return defaultValue;
        }
    }

    private Instant parseInstant(
            String value,
            Instant fallback
    ) {

        if (value == null
                || value.isBlank()) {
            return fallback;
        }

        try {
            return Instant.parse(value);
        }
        catch (Exception ignored) {
            return fallback;
        }
    }

    private void putText(
            ObjectNode target,
            String field,
            String value
    ) {

        if (value != null
                && !value.isBlank()) {

            target.put(
                    field,
                    value
            );
        }
    }

    private void putLongIfPresent(
            ObjectNode target,
            String field,
            long value
    ) {

        if (value != 0) {

            target.put(
                    field,
                    value
            );
        }
    }

    private String firstNonBlank(
            String first,
            String second
    ) {

        return first != null
                && !first.isBlank()
                ? first
                : second;
    }

    public record Top100UpdateResult(
            int acceptedPlayers,
            int newPlayers
    ) {
    }

    public record MapMergeResult(
            int acceptedPlayers,
            int detectedMovements,
            int crossSourceMovements,
            int addedMovements
    ) {
    }
}