package com.hacademy.datahub.web;

import java.io.IOException;
import java.util.UUID;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.hacademy.datahub.security.ScannerAuthenticationFilter;
import com.hacademy.datahub.service.CityRewardService;
import com.hacademy.datahub.service.CrossPvpTop100Service;
import com.hacademy.datahub.service.FortCacheService;
import com.hacademy.datahub.service.RequestDeduplicator;
import com.hacademy.datahub.service.SeasonalServerListService;
import com.hacademy.datahub.service.SurveyStorageService;
import com.hacademy.datahub.service.ThiefService;
import com.hacademy.datahub.storage.EventJournal;
import com.hacademy.datahub.top100.Top100BatchService;
import com.hacademy.datahub.top100.Top100CompleteRequest;

import jakarta.servlet.http.HttpServletRequest;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/v1")
public class IngestController {

    private final CityRewardService cityRewards;
    private final ThiefService thieves;
    private final SurveyStorageService surveys;
    private final Top100BatchService top100Batches;
    private final SeasonalServerListService seasonalServerLists;
    private final FortCacheService fortCaches;
    private final CrossPvpTop100Service crossPvpTop100;

    private final RequestDeduplicator deduplicator;
    private final EventJournal journal;
    private final ObjectMapper objectMapper;

    public IngestController(
            CityRewardService cityRewards,
            ThiefService thieves,
            SurveyStorageService surveys,
            Top100BatchService top100Batches,
            SeasonalServerListService seasonalServerLists,
            FortCacheService fortCaches,
            CrossPvpTop100Service crossPvpTop100,
            RequestDeduplicator deduplicator,
            EventJournal journal,
            ObjectMapper objectMapper
    ) {
        this.cityRewards = cityRewards;
        this.thieves = thieves;
        this.surveys = surveys;
        this.top100Batches = top100Batches;
        this.seasonalServerLists = seasonalServerLists;
        this.fortCaches = fortCaches;
        this.crossPvpTop100 = crossPvpTop100;

        this.deduplicator = deduplicator;
        this.journal = journal;
        this.objectMapper = objectMapper;
    }

    /**
     * 시즌 서버 목록 업로드.
     *
     * POST /api/v1/server-lists/seasonal
     */
    @PostMapping("/server-lists/seasonal")
    public ResponseEntity<ApiResponse> seasonalServerList(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        String kind =
                payload == null
                        ? ""
                        : payload.path("kind")
                                .stringValue("");

        String dataset =
                "seasonal-popular".equals(kind)
                        ? SeasonalServerListService.DATASET_POPULAR
                        : SeasonalServerListService.DATASET_CURRENT;

        return accept(
                dataset,
                payload,
                requestId,
                request,
                () -> seasonalServerLists.replace(payload)
        );
    }

    /**
     * 도시보상 업로드.
     *
     * POST /api/v1/city-rewards/server
     */
    @PostMapping("/city-rewards/server")
    public ResponseEntity<ApiResponse> cityReward(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                CityRewardService.DATASET,
                payload,
                requestId,
                request,
                () -> cityRewards.replaceServer(payload)
        );
    }

    /**
     * 도둑 위치 업로드.
     *
     * POST /api/v1/thieves/detected
     */
    @PostMapping("/thieves/detected")
    public ResponseEntity<ApiResponse> thief(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                ThiefService.DATASET,
                payload,
                requestId,
                request,
                () -> thieves.mergeDetected(payload)
        );
    }

    /**
     * 서버 지도/풀스캔 결과 업로드.
     *
     * POST /api/v1/map/server
     */
    @PostMapping("/map/server")
    public ResponseEntity<ApiResponse> map(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                "map",
                payload,
                requestId,
                request,
                () -> surveys.saveServer(
                        "map",
                        payload
                )
        );
    }

    /**
     * 활성 길드 빠른보상 앵커 캐시 업로드.
     *
     * 서버 하나의 캐시를 전달하지만
     * 실제 저장은 전체 서버 캐시 aggregate 파일에 병합한다.
     *
     * POST /api/v1/fort-cache/server
     */
    @PostMapping("/fort-cache/server")
    public ResponseEntity<ApiResponse> fortCache(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                FortCacheService.DATASET,
                payload,
                requestId,
                request,
                () -> fortCaches.replaceServer(payload)
        );
    }

    /**
     * Top100 서버 조사 결과 업로드.
     *
     * POST /api/v1/top100/server
     */
    @PostMapping("/top100/server")
    public ResponseEntity<ApiResponse> top100(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                "top100",
                payload,
                requestId,
                request,
                () -> {
                    Top100BatchService.BatchResult result =
                            top100Batches.acceptServer(
                                    payload
                            );

                    return result.newlyAccepted()
                            ? 1
                            : 0;
                }
        );
    }

    /**
     * Top100 배치 완료 처리.
     *
     * POST /api/v1/top100/complete
     */
    @PostMapping("/top100/complete")
    public ResponseEntity<Top100BatchService.BatchResult> completeTop100(
            @RequestBody Top100CompleteRequest completion,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String suppliedRequestId,
            HttpServletRequest request
    ) throws IOException {

        String scannerId =
                scannerId(request);

        String requestId =
                requestId(suppliedRequestId);

        /*
         * 완료 처리는 자체적으로 멱등적이다.
         *
         * 동일 요청이 다시 들어와도 현재 배치 상태를 계산하여 반환한다.
         */
        Top100BatchService.BatchResult result =
                top100Batches.requestCompletion(
                        completion.batchId(),
                        completion.expectedServers()
                );

        /*
         * Journal은 동일 requestId에 대해 한 번만 기록한다.
         */
        if (deduplicator.first(
                scannerId,
                requestId
        )) {

            JsonNode journalPayload =
                    objectMapper.valueToTree(
                            completion
                    );

            journal.append(
                    "top100-complete",
                    scannerId,
                    requestId,
                    journalPayload
            );
        }

        return ResponseEntity
                .accepted()
                .body(result);
    }

    /**
     * 공통 ingest 처리.
     *
     * 1. scannerId 확인
     * 2. requestId 결정
     * 3. 중복 요청 차단
     * 4. 실제 저장
     * 5. journal 기록
     */
    private ResponseEntity<ApiResponse> accept(
            String dataset,
            JsonNode payload,
            String suppliedRequestId,
            HttpServletRequest request,
            IoIntSupplier operation
    ) throws IOException {

        String scannerId =
                scannerId(request);

        String requestId =
                requestId(
                        suppliedRequestId
                );

        /*
         * 동일 scanner + requestId는
         * 저장 작업을 다시 수행하지 않는다.
         */
        if (!deduplicator.first(
                scannerId,
                requestId
        )) {

            return ResponseEntity
                    .ok(
                            ApiResponse.accepted(
                                    dataset,
                                    0,
                                    requestId
                            )
                    );
        }

        int accepted =
                operation.getAsInt();

        journal.append(
                dataset,
                scannerId,
                requestId,
                payload
        );

        return ResponseEntity
                .accepted()
                .body(
                        ApiResponse.accepted(
                                dataset,
                                accepted,
                                requestId
                        )
                );
    }

    /**
     * 인증 필터에서 등록한 조사기 ID 조회.
     */
    private String scannerId(
            HttpServletRequest request
    ) {

        Object value =
                request.getAttribute(
                        ScannerAuthenticationFilter
                                .SCANNER_ID_ATTRIBUTE
                );

        return value == null
                ? "unknown"
                : String.valueOf(value);
    }

    /**
     * 클라이언트가 X-Request-Id를 보내지 않은 경우
     * 서버에서 UUID를 생성한다.
     */
    private String requestId(
            String suppliedRequestId
    ) {

        return suppliedRequestId == null
                || suppliedRequestId.isBlank()

                ? UUID.randomUUID().toString()

                : suppliedRequestId.trim();
    }

    @FunctionalInterface
    private interface IoIntSupplier {

        int getAsInt()
                throws IOException;
    }
    
    @PostMapping("/trucks/players")
    public ResponseEntity<ApiResponse> trucks(
            @RequestBody JsonNode payload,
            @RequestHeader(value = "X-Request-Id", required = false) String requestId,
            HttpServletRequest request
    ) throws IOException {
        return accept(CrossPvpTop100Service.DATASET, payload, requestId, request,
                () -> crossPvpTop100.mergeTrucks(payload));
    }

    @PostMapping("/cross-pvp/top100")
    public ResponseEntity<ApiResponse> crossPvpTop100(
            @RequestBody JsonNode payload,
            @RequestHeader(
                    value = "X-Request-Id",
                    required = false
            ) String requestId,
            HttpServletRequest request
    ) throws IOException {

        return accept(
                CrossPvpTop100Service.DATASET,
                payload,
                requestId,
                request,
                () -> crossPvpTop100.replace(payload)
        );
    }
}
