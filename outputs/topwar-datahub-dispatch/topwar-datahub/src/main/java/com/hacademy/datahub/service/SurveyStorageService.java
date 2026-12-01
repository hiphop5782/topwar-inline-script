package com.hacademy.datahub.service;

import com.hacademy.datahub.publish.MapPublishQueue;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.io.IOException;

@Service
public class SurveyStorageService {
	
	private static final int MAX_PLAYERS_PER_SURVEY = 2_000;
	
    private static final Logger log =
            LoggerFactory.getLogger(
                    SurveyStorageService.class
            );

    private final AtomicJsonStorage storage;
    private final MapPublishQueue mapPublishQueue;
    private final UnifiedPlayerService unifiedPlayers;

    public SurveyStorageService(
            AtomicJsonStorage storage,
            MapPublishQueue mapPublishQueue,
            UnifiedPlayerService unifiedPlayers
    ) {
        this.storage = storage;
        this.mapPublishQueue = mapPublishQueue;
        this.unifiedPlayers = unifiedPlayers;
    }

    public synchronized int saveServer(
            String dataset,
            JsonNode payload
    ) throws IOException {
        long serverId =
                JsonPayloads.requiredServerId(payload);

        if ("map".equals(dataset)) {
            int acceptedPlayers =
                    validateMapPayload(
                            serverId,
                            payload
                    );

            // 검증을 통과한 완전한 지도 결과만 기존 파일을 교체한다.
            storage.writeData(
                    "map/servers/"
                            + serverId
                            + ".json",
                    payload
            );

            mapPublishQueue.markChanged(serverId);

            try {

                UnifiedPlayerService.MapMergeResult merge =
                        unifiedPlayers.mergeMapSurvey(
                                payload
                        );

                log.info(
                        "Map unified merge completed: "
                                + "serverId={}, players={}, movements={}, "
                                + "crossSource={}, added={}",
                        serverId,
                        merge.acceptedPlayers(),
                        merge.detectedMovements(),
                        merge.crossSourceMovements(),
                        merge.addedMovements()
                );

            }
            catch (Exception error) {

                /*
                 * 중요한 부분.
                 *
                 * 통합 로직 오류 때문에 이미 정상적으로 조사한
                 * Map 원본까지 폐기하면 안 된다.
                 */
                log.error(
                        "Map unified merge failed after raw map save: serverId={}",
                        serverId,
                        error
                );
            }

            return acceptedPlayers;
        }

        storage.writeData(
                dataset
                        + "/servers/"
                        + serverId
                        + ".json",
                payload
        );

        return payload.path("locations").isArray()
                ? payload.path("locations").size()
                : 1;
    }

    private int validateMapPayload(
            long serverId,
            JsonNode payload
    ) {
        if (payload == null || !payload.isObject()) {
            rejectMap(
                    serverId,
                    "payload is not a JSON object"
            );
        }

        JsonNode players =
                payload.path("players");

        if (!players.isArray()) {
            rejectMap(
                    serverId,
                    "players is missing or is not an array"
            );
        }

        if (players.isEmpty()) {
            rejectMap(
                    serverId,
                    "players array is empty"
            );
        }

        JsonNode summary =
                payload.path("summary");

        if (!summary.isObject()) {
            rejectMap(
                    serverId,
                    "summary is missing or is not an object"
            );
        }

        int actualPlayers =
                players.size();
        

        //인원수제한 추가
		if (actualPlayers > MAX_PLAYERS_PER_SURVEY) {
		    rejectMap(
		            serverId,
		            "players exceeds maximum"
		                    + ": actual="
		                    + actualPlayers
		                    + ", maximum="
		                    + MAX_PLAYERS_PER_SURVEY
		    );
		}

        int summaryPlayers =
                summary.path("players")
                        .intValue(actualPlayers);

        if (summaryPlayers <= 0) {
            rejectMap(
                    serverId,
                    "summary.players is zero"
            );
        }

        if (summaryPlayers != actualPlayers) {
            rejectMap(
                    serverId,
                    "summary.players does not match players array"
                            + ": summary="
                            + summaryPlayers
                            + ", actual="
                            + actualPlayers
            );
        }

        JsonNode alliances =
                payload.path("alliances");

        if (!alliances.isMissingNode()
                && !alliances.isArray()) {
            rejectMap(
                    serverId,
                    "alliances is not an array"
            );
        }

        return actualPlayers;
    }

    private int arraySize(JsonNode value) {
        return value != null && value.isArray()
                ? value.size()
                : 0;
    }

    private void rejectMap(
            long serverId,
            String reason
    ) {
        log.warn(
                "Empty or invalid map survey rejected: serverId={}, reason={}",
                serverId,
                reason
        );

        throw new IllegalArgumentException(
                "Invalid map survey for server "
                        + serverId
                        + ": "
                        + reason
        );
    }
}