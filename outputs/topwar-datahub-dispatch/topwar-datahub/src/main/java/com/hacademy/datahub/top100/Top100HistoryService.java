package com.hacademy.datahub.top100;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;

import com.hacademy.datahub.service.MovementHistoryService;
import com.hacademy.datahub.service.UnifiedPlayerService;
import com.hacademy.datahub.storage.AtomicJsonStorage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class Top100HistoryService {

    private static final Pattern SAFE_BATCH_ID =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$");

    private static final ZoneOffset TOPWAR_TIMEZONE =
            ZoneOffset.ofHours(8);

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;

    /*
     * Top100 / Map 공통 이동이력 관리자.
     *
     * 이전에는 Top100HistoryService가 movement/*.json을
     * 직접 수정했지만 이제 Map도 같은 이동파일을 수정하므로
     * MovementHistoryService 한 곳으로 통합한다.
     */
    private final MovementHistoryService movementHistory;

    /*
     * UID 기준 Top100 + Map 통합 상태.
     *
     * Top100에서 마지막으로 어느 서버에서 확인됐는지를
     * 보존하고 있다가 Map 조사와 교차 비교한다.
     */
    private final UnifiedPlayerService unifiedPlayers;

    public Top100HistoryService(
            AtomicJsonStorage storage,
            ObjectMapper objectMapper,
            MovementHistoryService movementHistory,
            UnifiedPlayerService unifiedPlayers
    ) {
        this.storage = storage;
        this.objectMapper = objectMapper;
        this.movementHistory = movementHistory;
        this.unifiedPlayers = unifiedPlayers;
    }

    /**
     * Top100 Projection 완료 후 호출된다.
     *
     * 처리 내용
     *
     * 1. 직전 playerData와 현재 playerData 비교
     * 2. Top100 -> Top100 서버이동 검출
     * 3. 공통 MovementHistoryService에 이동 저장
     * 4. 닉네임 변경이력 저장
     * 5. 현재 Top100 전체를 UnifiedPlayerService에 반영
     * 6. GitHub publish 대상 outputFiles 갱신
     */
    public synchronized HistoryResult createHistory(
            String batchId
    ) throws IOException {

        String safeBatchId =
                validateBatchId(batchId);

        String batchBase =
                "top100/batches/" + safeBatchId;

        String manifestPath =
                batchBase + "/manifest.json";

        /*
         * -------------------------------------------------------
         * 1. Batch manifest 확인
         * -------------------------------------------------------
         */
        JsonNode storedManifest =
                storage.readData(manifestPath)
                        .orElseThrow(() ->
                                new IllegalArgumentException(
                                        "Top100 batch does not exist: "
                                                + safeBatchId
                                )
                        );

        if (!storedManifest.isObject()) {
            throw new IOException(
                    "Top100 manifest is not a JSON object"
            );
        }

        if (!storedManifest
                .path("projected")
                .booleanValue(false)) {

            throw new IllegalStateException(
                    "Top100 batch is not projected: "
                            + safeBatchId
            );
        }


        /*
         * -------------------------------------------------------
         * 2. 이전 / 현재 Top100 playerData
         * -------------------------------------------------------
         */

        JsonNode previousData =
                storage
                        .readData(
                                batchBase
                                        + "/previous-playerData.json"
                        )
                        .orElseGet(
                                objectMapper::createArrayNode
                        );

        JsonNode currentData =
                storage
                        .readData(
                                "database-output/power/playerData.json"
                        )
                        .orElseThrow(() ->
                                new IllegalStateException(
                                        "Projected playerData.json does not exist"
                                )
                        );


        /*
         * -------------------------------------------------------
         * 3. UID 인덱스 생성
         * -------------------------------------------------------
         */

        PlayerIndex previous =
                buildIndex(previousData);

        PlayerIndex current =
                buildIndex(currentData);

        Instant detectedAt =
                Instant.now();


        /*
         * -------------------------------------------------------
         * 4. Top100 -> Top100 이동 검출
         * -------------------------------------------------------
         */

        List<ObjectNode> movementRows =
                buildMovementRows(
                        previous,
                        current,
                        detectedAt
                );

        /*
         * 이제 이동이력은 Top100뿐 아니라 Map에서도 생성한다.
         *
         * 따라서 어떤 데이터 소스에서 발견된 이동인지
         * 명확히 표시한다.
         */
        for (ObjectNode movement : movementRows) {

            movement.put(
                    "source",
                    "TOP100"
            );

            movement.put(
                    "fromSource",
                    "TOP100"
            );

            movement.put(
                    "toSource",
                    "TOP100"
            );

            /*
             * Top100 랭킹 데이터만으로 발견했으므로
             * MAP 실제 기지 확인 전까지 DETECTED.
             */
            movement.put(
                    "status",
                    "DETECTED"
            );

            movement.put(
                    "detectedByTop100",
                    true
            );

            movement.put(
                    "detectedByMap",
                    false
            );
        }


        /*
         * -------------------------------------------------------
         * 5. 공통 Movement History에 저장
         * -------------------------------------------------------
         *
         * 중복판정:
         *
         * UID + fromServer + toServer
         *
         * 동일 이동을 Map에서 다시 확인하면 새 행을 만들지 않고
         * 기존 이동을 CONFIRMED 상태로 강화한다.
         */

        MovementHistoryService.MergeResult movementResult =
                movementHistory.merge(
                        movementRows
                );


        /*
         * -------------------------------------------------------
         * 6. 닉네임 변경 검출
         * -------------------------------------------------------
         */

        List<ObjectNode> nicknameRows =
                buildNicknameRows(
                        previous,
                        current,
                        detectedAt
                );

        String date =
                LocalDate
                        .now(TOPWAR_TIMEZONE)
                        .toString();

        String nicknamePath =
                "database-output/power/nickname/"
                        + date
                        + ".json";

        int addedNicknames =
                appendHistory(
                        nicknamePath,
                        date,
                        nicknameRows,
                        this::nicknameKey
                );


        /*
         * -------------------------------------------------------
         * 7. 현재 Top100 전체를 UID 통합 인덱스에 반영
         * -------------------------------------------------------
         *
         * 매우 중요.
         *
         * 이번 Top100에서 사라졌다고 기존 UID를 삭제하지 않는다.
         *
         * 예:
         *
         * 9/10
         * Top100 -> UID 10001 / server 3223
         *
         * 9/11
         * Top100에서 사라짐
         *
         * 9/15
         * Map -> UID 10001 / server 4495
         *
         * => UnifiedPlayerService가
         *    3223 -> 4495 이동을 감지할 수 있다.
         */

        UnifiedPlayerService.Top100UpdateResult unifiedResult =
                unifiedPlayers.updateTop100Snapshot(
                        currentData,
                        detectedAt
                );


        /*
         * -------------------------------------------------------
         * 8. Manifest 업데이트
         * -------------------------------------------------------
         */

        ObjectNode manifest =
                (ObjectNode)
                        storedManifest.deepCopy();

        manifest.put(
                "historyCreated",
                true
        );

        manifest.put(
                "historyCreatedAt",
                detectedAt.toString()
        );


        /*
         * Top100에서 이번에 발견한 이동 수
         */
        manifest.put(
                "movementDetectedCount",
                movementRows.size()
        );

        /*
         * 실제 신규 movement 행
         */
        manifest.put(
                "movementAddedCount",
                movementResult.addedCount()
        );

        /*
         * 이미 존재하던 이동이 Map/Top100 증거에 의해
         * 갱신된 수
         */
        manifest.put(
                "movementUpdatedCount",
                movementResult.updatedCount()
        );


        /*
         * Nickname
         */
        manifest.put(
                "nicknameDetectedCount",
                nicknameRows.size()
        );

        manifest.put(
                "nicknameAddedCount",
                addedNicknames
        );


        /*
         * Unified Player Index 통계
         */
        manifest.put(
                "unifiedTop100AcceptedCount",
                unifiedResult.acceptedPlayers()
        );

        manifest.put(
                "unifiedTop100NewCount",
                unifiedResult.newPlayers()
        );


        /*
         * 이전/현재 Top100 인덱스 상태도 남겨두면
         * 조사 오류 확인할 때 매우 유용하다.
         */
        manifest.put(
                "previousPlayerSourceCount",
                previous.sourceCount()
        );

        manifest.put(
                "previousPlayerInvalidCount",
                previous.invalidRows()
        );

        manifest.put(
                "previousPlayerConflictCount",
                previous.conflictingUidCount()
        );

        manifest.put(
                "currentPlayerSourceCount",
                current.sourceCount()
        );

        manifest.put(
                "currentPlayerInvalidCount",
                current.invalidRows()
        );

        manifest.put(
                "currentPlayerConflictCount",
                current.conflictingUidCount()
        );


        /*
         * -------------------------------------------------------
         * 9. GitHub publish 대상 파일 갱신
         * -------------------------------------------------------
         */

        ArrayNode outputFiles =
                manifest
                        .path("outputFiles")
                        .isArray()

                        ? (ArrayNode)
                                manifest
                                        .path("outputFiles")
                                        .deepCopy()

                        : objectMapper
                                .createArrayNode();


        Set<String> existingPaths =
                new HashSet<>();

        outputFiles.forEach(value -> {

            String path =
                    value.stringValue(null);

            if (path != null) {
                existingPaths.add(path);
            }
        });


        /*
         * -------------------------------------------------------
         * MovementHistoryService가 수정한 모든 movement 파일 추가
         * -------------------------------------------------------
         *
         * 이것이 중요한 이유:
         *
         * Map 조사에서 발견된 이동은 Top100 batch와 무관한
         * 시점에 생성될 수 있다.
         *
         * MovementHistoryService가 dirty 상태로 기억하고 있다가
         * 다음 Top100 publish 때 GitHub에 같이 전송한다.
         */

        List<String> dirtyMovementPaths =
                movementHistory
                        .dirtyPaths()
                        .stream()
                        .sorted()
                        .toList();

        for (
                String movementPath
                : dirtyMovementPaths
        ) {

            if (
                    movementPath == null
                            || !movementPath.startsWith(
                            "database-output/power/movement/"
                    )
            ) {
                continue;
            }

            if (
                    existingPaths.add(
                            movementPath
                    )
            ) {

                outputFiles.add(
                        movementPath
                );
            }
        }


        /*
         * 닉네임 변경 파일은 기존 방식 유지
         */
        if (
                addedNicknames > 0
                        && existingPaths.add(
                        nicknamePath
                )
        ) {

            outputFiles.add(
                    nicknamePath
            );
        }


        manifest.set(
                "outputFiles",
                outputFiles
        );

        storage.writeData(
                manifestPath,
                manifest
        );


        /*
         * -------------------------------------------------------
         * 10. 결과 반환
         * -------------------------------------------------------
         *
         * 기존 HistoryResult 인터페이스는 그대로 유지한다.
         */

        return new HistoryResult(
                safeBatchId,
                movementRows.size(),
                movementResult.addedCount(),
                nicknameRows.size(),
                addedNicknames,
                detectedAt
        );
    }


    /**
     * Top100 playerData -> UID 기준 인덱스
     *
     * 같은 UID가 같은 조사 결과 안에서 서로 다른 서버에
     * 동시에 존재하면 랭킹 데이터 반영지연일 수 있으므로
     * 이동판정에서 제외한다.
     */
    private PlayerIndex buildIndex(
            JsonNode data
    ) {

        JsonNode rows =
                data.isArray()
                        ? data
                        : data.path("playerList");

        Map<String, ObjectNode> byUid =
                new LinkedHashMap<>();

        Set<String> conflicts =
                new HashSet<>();

        int sourceCount =
                0;

        int invalidRows =
                0;


        if (rows.isArray()) {

            for (JsonNode raw : rows) {

                sourceCount++;

                ObjectNode player =
                        compactPlayer(raw);

                String uid =
                        text(
                                player,
                                "uid"
                        );

                long server =
                        number(
                                player,
                                "server",
                                0
                        );


                if (
                        uid == null
                                || server <= 0
                ) {

                    invalidRows++;

                    continue;
                }


                ObjectNode previous =
                        byUid.get(uid);


                /*
                 * 첫 관측
                 */
                if (previous == null) {

                    byUid.put(
                            uid,
                            player
                    );

                    continue;
                }


                /*
                 * 동일 Top100 snapshot 안에서
                 *
                 * UID 123 = 3223
                 * UID 123 = 4495
                 *
                 * 두 서버에 동시에 있으면
                 * 랭킹 반영지연 가능성이 있으므로 제외.
                 */
                if (
                        number(
                                previous,
                                "server",
                                0
                        ) != server
                ) {

                    conflicts.add(uid);

                    continue;
                }


                /*
                 * 같은 서버의 중복 row라면
                 * 더 높은 score를 대표값으로 사용.
                 */
                if (
                        number(
                                player,
                                "score",
                                0
                        )
                                >
                                number(
                                        previous,
                                        "score",
                                        0
                                )
                ) {

                    byUid.put(
                            uid,
                            player
                    );
                }
            }
        }


        /*
         * 충돌 UID는 이동판정에서 제외
         */
        conflicts.forEach(
                byUid::remove
        );


        return new PlayerIndex(
                byUid,
                sourceCount,
                invalidRows,
                conflicts.size()
        );
    }


    /**
     * Top100 Player를 이동/닉네임 비교에 필요한
     * 최소 필드로 정규화한다.
     */
    private ObjectNode compactPlayer(
            JsonNode player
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


        putNumber(
                result,
                "server",
                firstNumber(
                        player,
                        "server",
                        "serverNumber",
                        "serverId",
                        "worldId"
                )
        );


        putNumber(
                result,
                "rank",
                firstNumber(
                        player,
                        "rank"
                )
        );


        putNumber(
                result,
                "score",
                firstNumber(
                        player,
                        "score",
                        "cp",
                        "power"
                )
        );


        putNumber(
                result,
                "level",
                firstNumber(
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


        return result;
    }


    /**
     * 이전 Top100 / 현재 Top100의 서버번호를 UID 기준 비교.
     */
    private List<ObjectNode> buildMovementRows(
            PlayerIndex previous,
            PlayerIndex current,
            Instant detectedAt
    ) {

        List<ObjectNode> rows =
                new ArrayList<>();


        for (
                Map.Entry<String, ObjectNode> entry
                : current.byUid().entrySet()
        ) {

            String uid =
                    entry.getKey();

            ObjectNode before =
                    previous
                            .byUid()
                            .get(uid);

            ObjectNode after =
                    entry.getValue();


            /*
             * 이전 데이터에 UID가 없으면
             * 서버이동이라고 단정할 수 없다.
             */
            if (before == null) {
                continue;
            }


            long fromServer =
                    number(
                            before,
                            "server",
                            0
                    );

            long toServer =
                    number(
                            after,
                            "server",
                            0
                    );


            if (
                    fromServer <= 0
                            || toServer <= 0
                            || fromServer == toServer
            ) {

                continue;
            }


            ObjectNode row =
                    objectMapper
                            .createObjectNode();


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
                                    after,
                                    "nickname"
                            ),
                            text(
                                    before,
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


            /*
             * 기존 구조 유지.
             *
             * MovementHistoryService의 source 필드는
             * createHistory()에서 추가한다.
             */
            row.set(
                    "from",
                    before.deepCopy()
            );


            row.set(
                    "to",
                    after.deepCopy()
            );


            rows.add(row);
        }


        rows.sort(
                Comparator

                        .comparingLong(
                                (ObjectNode row) ->
                                        number(
                                                row,
                                                "fromServer",
                                                0
                                        )
                        )

                        .thenComparingLong(
                                row ->
                                        number(
                                                row,
                                                "toServer",
                                                0
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "nickname"
                                                )
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "uid"
                                                )
                                        )
                        )
        );


        return rows;
    }


    /**
     * 닉네임 변경 검출.
     *
     * 이 부분은 기존 구조를 그대로 유지한다.
     */
    private List<ObjectNode> buildNicknameRows(
            PlayerIndex previous,
            PlayerIndex current,
            Instant detectedAt
    ) {

        List<ObjectNode> rows =
                new ArrayList<>();


        for (
                Map.Entry<String, ObjectNode> entry
                : current.byUid().entrySet()
        ) {

            ObjectNode before =
                    previous
                            .byUid()
                            .get(
                                    entry.getKey()
                            );

            ObjectNode after =
                    entry.getValue();


            if (before == null) {
                continue;
            }


            String fromNickname =
                    text(
                            before,
                            "nickname"
                    );

            String toNickname =
                    text(
                            after,
                            "nickname"
                    );


            if (
                    fromNickname == null
                            || toNickname == null
                            || fromNickname.equals(
                            toNickname
                    )
            ) {

                continue;
            }


            long fromServer =
                    number(
                            before,
                            "server",
                            0
                    );

            long toServer =
                    number(
                            after,
                            "server",
                            0
                    );


            ObjectNode row =
                    objectMapper
                            .createObjectNode();


            row.put(
                    "detectedAt",
                    detectedAt.toString()
            );


            row.put(
                    "uid",
                    entry.getKey()
            );


            row.put(
                    "fromNickname",
                    fromNickname
            );


            row.put(
                    "toNickname",
                    toNickname
            );


            if (toServer > 0) {

                row.put(
                        "server",
                        toServer
                );
            }
            else {

                row.putNull(
                        "server"
                );
            }


            if (fromServer > 0) {

                row.put(
                        "fromServer",
                        fromServer
                );
            }
            else {

                row.putNull(
                        "fromServer"
                );
            }


            if (toServer > 0) {

                row.put(
                        "toServer",
                        toServer
                );
            }
            else {

                row.putNull(
                        "toServer"
                );
            }


            row.put(
                    "serverChanged",
                    fromServer > 0
                            && toServer > 0
                            && fromServer
                            != toServer
            );


            row.set(
                    "from",
                    before.deepCopy()
            );


            row.set(
                    "to",
                    after.deepCopy()
            );


            rows.add(row);
        }


        rows.sort(
                Comparator

                        .comparingLong(
                                (ObjectNode row) ->
                                        number(
                                                row,
                                                "toServer",
                                                number(
                                                        row,
                                                        "server",
                                                        0
                                                )
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "fromNickname"
                                                )
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "toNickname"
                                                )
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "uid"
                                                )
                                        )
                        )
        );


        return rows;
    }


    /**
     * 닉네임 변경이력 저장.
     *
     * Movement는 MovementHistoryService로 이동했으므로
     * 현재 이 메서드는 nickname history 용도로 사용한다.
     */
    private int appendHistory(
            String path,
            String date,
            List<ObjectNode> detectedRows,
            KeyFunction keyFunction
    ) throws IOException {

        if (detectedRows.isEmpty()) {
            return 0;
        }


        JsonNode existing =
                storage
                        .readData(path)
                        .orElse(null);


        ObjectNode history =
                objectMapper
                        .createObjectNode();


        ArrayNode rows =
                objectMapper
                        .createArrayNode();

        if (
                existing != null
                        && existing.isArray()
        ) {

            for (JsonNode value : existing) {

                rows.add(
                        value.deepCopy()
                );
            }
        }
        else if (
                existing != null
                        && existing.isObject()
        ) {

            history =
                    (ObjectNode)
                            existing.deepCopy();

            JsonNode existingRows =
                    history.path(
                            "rows"
                    );

            if (existingRows.isArray()) {

                for (JsonNode value : existingRows) {

                    rows.add(
                            value.deepCopy()
                    );
                }
            }
        }


        Set<String> keys =
                new HashSet<>();


        rows.forEach(
                row ->
                        keys.add(
                                keyFunction.key(
                                        row
                                )
                        )
        );


        int added =
                0;


        for (
                ObjectNode row
                : detectedRows
        ) {

            if (
                    keys.add(
                            keyFunction.key(
                                    row
                            )
                    )
            ) {

                rows.add(
                        row
                );

                added++;
            }
        }


        /*
         * 전부 기존 데이터라면 파일 재작성 불필요.
         */
        if (added == 0) {
            return 0;
        }


        List<JsonNode> sorted =
                new ArrayList<>();


        rows.forEach(
                sorted::add
        );


        sorted.sort(
                Comparator

                        .comparing(
                                (JsonNode row) ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "detectedAt"
                                                )
                                        )
                        )

                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "uid"
                                                )
                                        )
                        )
        );


        rows.removeAll();

        sorted.forEach(
                rows::add
        );


        history.put(
                "version",
                1
        );


        history.put(
                "date",
                date
        );


        history.put(
                "serverTimezone",
                "UTC+8"
        );


        history.put(
                "serverResetAt",
                "00:00 UTC+8 (01:00 Asia/Seoul)"
        );


        history.put(
                "updatedAt",
                Instant.now()
                        .toString()
        );


        history.set(
                "rows",
                rows
        );


        storage.writeData(
                path,
                history
        );


        return added;
    }


    /**
     * 닉네임 변경 중복판정 키.
     */
    private String nicknameKey(
            JsonNode row
    ) {

        return valueOrEmpty(
                text(
                        row,
                        "uid"
                )
        )
                + "|"
                + valueOrEmpty(
                text(
                        row,
                        "fromNickname"
                )
        )
                + "|"
                + valueOrEmpty(
                text(
                        row,
                        "toNickname"
                )
        )
                + "|"
                + number(
                row,
                "fromServer",
                0
        )
                + "|"
                + number(
                row,
                "toServer",
                0
        );
    }


    private String firstText(
            JsonNode node,
            String... fields
    ) {

        for (String field : fields) {

            JsonNode value =
                    node.get(field);


            if (
                    value == null
                            || value.isNull()
            ) {
                continue;
            }


            String text =
                    value.isString()
                            ? value.stringValue()
                            : value.toString();


            if (
                    text != null
                            && !text.trim().isEmpty()
            ) {

                return text.trim();
            }
        }


        return null;
    }


    private Long firstNumber(
            JsonNode node,
            String... fields
    ) {

        for (String field : fields) {

            JsonNode value =
                    node.get(field);


            if (
                    value != null
                            && value.isNumber()
            ) {

                return value.longValue();
            }


            /*
             * 혹시 숫자가 문자열 형태로 들어오는 경우도 허용.
             *
             * 기존 코드보다 약간 더 안전하게 처리한다.
             */
            if (
                    value != null
                            && value.isString()
            ) {

                try {

                    return Long.parseLong(
                            value.stringValue()
                                    .trim()
                    );

                }
                catch (Exception ignored) {
                }
            }
        }


        return null;
    }


    private void putText(
            ObjectNode target,
            String field,
            String value
    ) {

        if (value == null) {

            target.putNull(
                    field
            );
        }
        else {

            target.put(
                    field,
                    value
            );
        }
    }


    private void putNumber(
            ObjectNode target,
            String field,
            Long value
    ) {

        if (value == null) {

            target.putNull(
                    field
            );
        }
        else {

            target.put(
                    field,
                    value
            );
        }
    }


    private String text(
            JsonNode node,
            String field
    ) {

        if (node == null) {
            return null;
        }


        JsonNode value =
                node.get(field);


        if (
                value == null
                        || value.isNull()
        ) {

            return null;
        }


        String result;


        if (value.isString()) {

            result =
                    value.stringValue();
        }
        else {

            result =
                    value.asText("");
        }


        if (
                result == null
                        || result.trim().isEmpty()
        ) {

            return null;
        }


        return result.trim();
    }


    private long number(
            JsonNode node,
            String field,
            long defaultValue
    ) {

        if (node == null) {
            return defaultValue;
        }


        JsonNode value =
                node.get(field);


        if (
                value == null
                        || value.isNull()
        ) {

            return defaultValue;
        }


        if (value.isNumber()) {

            return value.longValue();
        }


        if (value.isString()) {

            try {

                return Long.parseLong(
                        value.stringValue()
                                .trim()
                );

            }
            catch (Exception ignored) {
            }
        }


        return defaultValue;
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


    private String valueOrEmpty(
            String value
    ) {

        return value == null
                ? ""
                : value;
    }


    private String validateBatchId(
            String batchId
    ) {

        String value =
                batchId == null
                        ? ""
                        : batchId.trim();


        if (
                !SAFE_BATCH_ID
                        .matcher(value)
                        .matches()
        ) {

            throw new IllegalArgumentException(
                    "Invalid Top100 batchId"
            );
        }


        return value;
    }


    @FunctionalInterface
    private interface KeyFunction {

        String key(
                JsonNode row
        );
    }


    private record PlayerIndex(
            Map<String, ObjectNode> byUid,
            int sourceCount,
            int invalidRows,
            int conflictingUidCount
    ) {
    }


    /**
     * 외부에서 사용하던 기존 record 구조는 유지.
     *
     * Top100GithubPublisher가 현재 반환값을 직접 사용하지 않더라도
     * 기존 API 호환성을 유지한다.
     */
    public record HistoryResult(
            String batchId,
            int movementDetectedCount,
            int movementAddedCount,
            int nicknameDetectedCount,
            int nicknameAddedCount,
            Instant createdAt
    ) {
    }
}