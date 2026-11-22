package com.hacademy.datahub.top100;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.GithubRepositoryClient;
import com.hacademy.datahub.service.MovementHistoryService;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.storage.StorageLayout;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
public class Top100GithubPublisher {

    private static final Logger log =
            LoggerFactory.getLogger(
                    Top100GithubPublisher.class
            );

    private static final String HASH_STATE_FILE =
            "top100-published-hashes.json";


    private final DataHubProperties properties;

    private final StorageLayout layout;

    private final AtomicJsonStorage storage;

    private final ObjectMapper objectMapper;

    private final GithubRepositoryClient github;

    private final Top100ProjectionService projectionService;

    private final Top100HistoryService historyService;


    /*
     * ---------------------------------------------------------
     * Top100 / Map 공통 movement dirty 상태 관리자
     * ---------------------------------------------------------
     *
     * Map 조사에서 movement가 생성될 수도 있기 때문에
     * Top100 배치만 기준으로 movement 업로드 여부를
     * 판단하면 안 된다.
     *
     * MovementHistoryService가 수정된 movement 파일을
     * dirty 상태로 보존한다.
     *
     * GitHub 반영이 끝난 뒤에만 acknowledgePublished()를
     * 호출하여 dirty 상태를 제거한다.
     */
    private final MovementHistoryService movementHistory;


    private Instant blockedUntil =
            Instant.EPOCH;

    private boolean publishing;


    public Top100GithubPublisher(
            DataHubProperties properties,
            StorageLayout layout,
            AtomicJsonStorage storage,
            ObjectMapper objectMapper,
            GithubRepositoryClient github,
            Top100ProjectionService projectionService,
            Top100HistoryService historyService,
            MovementHistoryService movementHistory
    ) {

        this.properties =
                properties;

        this.layout =
                layout;

        this.storage =
                storage;

        this.objectMapper =
                objectMapper;

        this.github =
                github;

        this.projectionService =
                projectionService;

        this.historyService =
                historyService;

        this.movementHistory =
                movementHistory;
    }


    /*
     * =========================================================
     * 자동 Publish
     * =========================================================
     */

    @Scheduled(fixedDelay = 5000)
    public synchronized void publishNextReadyBatch() {

        if (
                publishing
                        || !isEnabled()
                        || Instant.now()
                                .isBefore(
                                        blockedUntil
                                )
        ) {
            return;
        }


        Optional<ReadyBatch> next;

        try {

            next =
                    findNextReadyBatch();

        }
        catch (Exception error) {

            log.error(
                    "Failed to inspect Top100 batches",
                    error
            );

            return;
        }


        if (next.isEmpty()) {
            return;
        }


        publishing =
                true;


        try {

            publish(
                    next.get()
            );

            blockedUntil =
                    Instant.EPOCH;

        }
        catch (
                GithubRepositoryClient.GithubException error
        ) {

            blockedUntil =
                    calculateBlockedUntil(
                            error
                    );

            log.error(
                    "Top100 GitHub publish failed for {} "
                            + "(status={}, retryAt={}): {}",
                    next.get().batchId(),
                    error.getStatus(),
                    blockedUntil,
                    error.getMessage()
            );

        }
        catch (Exception error) {

            blockedUntil =
                    Instant.now()
                            .plus(
                                    Duration.ofMinutes(2)
                            );

            log.error(
                    "Top100 publish failed for {}; "
                            + "batch remains pending",
                    next.get().batchId(),
                    error
            );

        }
        finally {

            publishing =
                    false;
        }
    }


    /*
     * =========================================================
     * 수동 Publish
     * =========================================================
     */

    public synchronized boolean publishNow(
            String batchId
    ) {

        if (
                publishing
                        || !isEnabled()
        ) {
            return false;
        }


        publishing =
                true;


        try {

            ReadyBatch batch =
                    readReadyBatch(
                            batchId
                    )
                            .orElseThrow(() ->
                                    new IllegalArgumentException(
                                            "Top100 batch is not ready: "
                                                    + batchId
                                    )
                            );


            publish(
                    batch
            );


            blockedUntil =
                    Instant.EPOCH;


            return true;

        }
        catch (Exception error) {

            log.error(
                    "Manual Top100 publish failed for {}; "
                            + "batch remains pending",
                    batchId,
                    error
            );


            return false;

        }
        finally {

            publishing =
                    false;
        }
    }


    /*
     * =========================================================
     * 실제 GitHub Publish
     * =========================================================
     */

    private void publish(
            ReadyBatch batch
    ) throws IOException, InterruptedException {


        /*
         * ---------------------------------------------------------
         * 1. Top100 Projection
         * ---------------------------------------------------------
         */

        projectionService.project(
                batch.batchId()
        );


        /*
         * ---------------------------------------------------------
         * 2. History 생성
         * ---------------------------------------------------------
         *
         * 여기서
         *
         * - Top100 이동 감지
         * - nickname 변경 감지
         * - UnifiedPlayer 갱신
         * - Map에서 생성되어 dirty 상태인 movement 파일 추가
         *
         * 가 수행된다.
         */

        historyService.createHistory(
                batch.batchId()
        );


        /*
         * ---------------------------------------------------------
         * 3. Manifest 다시 읽기
         * ---------------------------------------------------------
         *
         * HistoryService가 outputFiles를 수정했으므로
         * 반드시 history 처리 이후 다시 읽어야 한다.
         */

        String manifestPath =
                manifestPath(
                        batch.batchId()
                );


        JsonNode storedManifest =
                storage
                        .readData(
                                manifestPath
                        )
                        .orElseThrow(() ->
                                new IOException(
                                        "Top100 manifest disappeared"
                                )
                        );


        if (!storedManifest.isObject()) {

            throw new IOException(
                    "Top100 manifest is invalid"
            );
        }


        /*
         * ---------------------------------------------------------
         * 4. 기존 Publish Hash
         * ---------------------------------------------------------
         */

        Map<String, String> previousHashes =
                readPublishedHashes();


        Map<String, String> nextHashes =
                new LinkedHashMap<>(
                        previousHashes
                );


        /*
         * 실제 GitHub commit 대상
         */
        List<GithubRepositoryClient.CommitFile>
                changedFiles =
                new ArrayList<>();


        /*
         * ---------------------------------------------------------
         * 이번 Publish 대상 movement 파일
         * ---------------------------------------------------------
         *
         * GitHub commit 성공 후 이 목록만
         * dirty 상태에서 제거한다.
         */
        List<String> publishedMovementPaths =
                new ArrayList<>();


        /*
         * ---------------------------------------------------------
         * 5. outputFiles 읽기
         * ---------------------------------------------------------
         */

        JsonNode outputFiles =
                storedManifest.path(
                        "outputFiles"
                );


        if (!outputFiles.isArray()) {

            throw new IOException(
                    "Top100 manifest has no outputFiles"
            );
        }


        /*
         * ---------------------------------------------------------
         * 6. 각 파일 Hash 비교
         * ---------------------------------------------------------
         */

        for (
                JsonNode pathNode
                : outputFiles
        ) {

            String localRelativePath =
                    pathNode.stringValue(
                            null
                    );


            if (
                    localRelativePath == null
                            || !localRelativePath
                            .startsWith(
                                    "database-output/"
                            )
            ) {

                continue;
            }


            /*
             * -----------------------------------------------------
             * Movement 파일이면 따로 기록
             * -----------------------------------------------------
             */

            if (
                    localRelativePath
                            .startsWith(
                                    "database-output/power/movement/"
                            )
            ) {

                publishedMovementPaths.add(
                        localRelativePath
                );
            }


            /*
             * -----------------------------------------------------
             * 실제 로컬 파일 경로
             * -----------------------------------------------------
             */

            Path file =
                    layout
                            .data()
                            .resolve(
                                    localRelativePath
                            )
                            .normalize();


            /*
             * Path Traversal 방지 +
             * 파일 존재 확인
             */

            if (
                    !file.startsWith(
                            layout.data()
                    )
                            || !Files
                            .isRegularFile(file)
            ) {

                throw new IOException(
                        "Top100 output file does not exist: "
                                + file
                );
            }


            /*
             * JSON을 한번 normalize한 뒤
             * 그 결과를 GitHub에 올린다.
             *
             * 들여쓰기나 whitespace 차이로
             * 불필요한 commit이 생기는 것을 방지.
             */

            byte[] normalizedJson =
                    normalizedJson(
                            file
                    );


            /*
             * database-output/
             *
             * 예:
             *
             * database-output/power/playerData.json
             *
             * ↓
             *
             * power/playerData.json
             */

            String remotePath =
                    localRelativePath
                            .substring(
                                    "database-output/"
                                            .length()
                            );


            String hash =
                    sha256(
                            normalizedJson
                    );


            nextHashes.put(
                    remotePath,
                    hash
            );


            /*
             * 이전 업로드 Hash와 같으면
             * GitHub commit 불필요.
             */

            if (
                    !hash.equals(
                            previousHashes.get(
                                    remotePath
                            )
                    )
            ) {

                changedFiles.add(
                        new GithubRepositoryClient.CommitFile(
                                remotePath,
                                normalizedJson
                        )
                );
            }
        }


        /*
         * ---------------------------------------------------------
         * 7. GitHub Commit
         * ---------------------------------------------------------
         */

        String commitSha =
                null;


        if (!changedFiles.isEmpty()) {

            DataHubProperties.Database database =
                    properties
                            .getGithub()
                            .getDatabase();


            GithubRepositoryClient.CommitResult result =
                    github.commitFiles(

                            database.getOwner(),

                            database.getRepository(),

                            database.getBranch(),

                            "Publish Top100 batch "
                                    + batch.batchId(),

                            changedFiles
                    );


            commitSha =
                    result.commitSha();


            /*
             * GitHub commit 성공 후에만 hash 저장.
             */

            writePublishedHashes(
                    nextHashes
            );


            log.info(
                    "Published Top100 batch {} "
                            + "with {} changed file(s), commit={}",
                    batch.batchId(),
                    result.fileCount(),
                    result.commitSha()
            );

        }
        else {

            /*
             * changedFiles가 0이라는 것은
             *
             * 현재 outputFiles가 이전에 GitHub에 반영했던
             * Hash와 모두 같다는 뜻이다.
             *
             * 따라서 movement dirty 상태도
             * 안전하게 해제할 수 있다.
             */

            log.info(
                    "Skipped Top100 GitHub commit for {} "
                            + "because every output file is unchanged",
                    batch.batchId()
            );
        }


        /*
         * ---------------------------------------------------------
         * 8. Manifest Publish 완료 처리
         * ---------------------------------------------------------
         */

        ObjectNode manifest =
                (ObjectNode)
                        storedManifest.deepCopy();


        manifest.put(
                "published",
                true
        );


        manifest.put(
                "publishedAt",
                Instant.now()
                        .toString()
        );


        manifest.put(
                "publishedFileCount",
                changedFiles.size()
        );


        manifest.put(
                "publishSkippedAsUnchanged",
                changedFiles.isEmpty()
        );


        /*
         * 이번 manifest에 포함된 movement 파일 개수
         */
        manifest.put(
                "publishedMovementFileCount",
                publishedMovementPaths.size()
        );


        if (commitSha == null) {

            manifest.putNull(
                    "githubCommitSha"
            );
        }
        else {

            manifest.put(
                    "githubCommitSha",
                    commitSha
            );
        }


        storage.writeData(
                manifestPath,
                manifest
        );


        /*
         * ---------------------------------------------------------
         * 9. Movement dirty 상태 해제
         * ---------------------------------------------------------
         *
         * 여기까지 왔다는 것은:
         *
         * A. GitHub commit 성공
         *
         * 또는
         *
         * B. 모든 파일 Hash가 기존 GitHub publish 상태와 동일
         *
         * 둘 중 하나다.
         *
         * 따라서 이번 outputFiles에 포함된 movement 파일은
         * dirty 상태에서 제거할 수 있다.
         *
         * acknowledge 실패는 GitHub publish 자체 실패로
         * 간주하지 않는다.
         *
         * dirty 상태가 남아 있어도 다음 Top100 publish 때
         * 다시 검사되므로 데이터 손실은 없다.
         */

        if (!publishedMovementPaths.isEmpty()) {

            try {

                movementHistory
                        .acknowledgePublished(
                                publishedMovementPaths
                        );


                log.info(
                        "Acknowledged {} published movement file(s) "
                                + "for Top100 batch {}",
                        publishedMovementPaths.size(),
                        batch.batchId()
                );

            }
            catch (IOException error) {

                /*
                 * GitHub에는 이미 정상 반영된 상태이므로
                 * 이 오류 때문에 batch publish 전체를
                 * 실패 처리하지 않는다.
                 */

                log.warn(
                        "Top100 batch {} was published, "
                                + "but movement dirty-state cleanup failed. "
                                + "It will be retried by a future publish.",
                        batch.batchId(),
                        error
                );
            }
        }
    }


    /*
     * =========================================================
     * Ready Batch 탐색
     * =========================================================
     */

    private Optional<ReadyBatch> findNextReadyBatch()
            throws IOException {

        Path batches =
                layout
                        .data()
                        .resolve(
                                "top100/batches"
                        )
                        .normalize();


        if (!Files.isDirectory(
                batches
        )) {

            return Optional.empty();
        }


        List<ReadyBatch> ready =
                new ArrayList<>();


        try (
                Stream<Path> directories =
                        Files.list(
                                batches
                        )
        ) {

            for (
                    Path directory
                    : directories
                    .filter(
                            Files::isDirectory
                    )
                    .toList()
            ) {

                readReadyBatch(
                        directory
                                .getFileName()
                                .toString()
                )
                        .ifPresent(
                                ready::add
                        );
            }
        }


        return ready
                .stream()

                .filter(
                        this::completionDelayElapsed
                )

                .min(
                        Comparator.comparing(
                                ReadyBatch::readyAt
                        )
                );
    }


    /*
     * =========================================================
     * Ready Batch 읽기
     * =========================================================
     */

    private Optional<ReadyBatch> readReadyBatch(
            String batchId
    ) throws IOException {

        JsonNode manifest =
                storage
                        .readData(
                                manifestPath(
                                        batchId
                                )
                        )
                        .orElse(null);


        if (
                manifest == null
                        || !manifest.isObject()
        ) {

            return Optional.empty();
        }


        if (
                !manifest
                        .path("ready")
                        .booleanValue(false)
        ) {

            return Optional.empty();
        }


        if (
                manifest
                        .path("published")
                        .booleanValue(false)
        ) {

            return Optional.empty();
        }


        Instant readyAt =
                instant(

                        manifest
                                .path("readyAt")
                                .stringValue(null),

                        manifest
                                .path("lastReceivedAt")
                                .stringValue(null)
                );


        return Optional.of(
                new ReadyBatch(
                        batchId,
                        readyAt
                )
        );
    }


    /*
     * =========================================================
     * Completion Delay
     * =========================================================
     */

    private boolean completionDelayElapsed(
            ReadyBatch batch
    ) {

        Duration delay =
                properties
                        .getGithub()
                        .getDatabase()
                        .getTop100()
                        .getCompletionDelay();


        return !Instant
                .now()
                .isBefore(
                        batch
                                .readyAt()
                                .plus(delay)
                );
    }


    /*
     * =========================================================
     * Published Hash 읽기
     * =========================================================
     */

    private Map<String, String>
            readPublishedHashes()
            throws IOException {

        Map<String, String> result =
                new LinkedHashMap<>();


        JsonNode root =
                storage
                        .readRuntime(
                                HASH_STATE_FILE
                        )
                        .orElse(null);


        if (
                root == null
                        || !root.isObject()
        ) {

            return result;
        }


        root.properties()
                .forEach(entry -> {

                    String value =
                            entry
                                    .getValue()
                                    .stringValue(
                                            null
                                    );


                    if (value != null) {

                        result.put(
                                entry.getKey(),
                                value
                        );
                    }
                });


        return result;
    }


    /*
     * =========================================================
     * Published Hash 저장
     * =========================================================
     */

    private void writePublishedHashes(
            Map<String, String> hashes
    ) throws IOException {

        ObjectNode root =
                objectMapper
                        .createObjectNode();


        hashes.forEach(
                root::put
        );


        storage.writeRuntime(
                HASH_STATE_FILE,
                root
        );
    }


    /*
     * =========================================================
     * JSON normalize
     * =========================================================
     */

    private byte[] normalizedJson(
            Path file
    ) throws IOException {

        JsonNode value =
                objectMapper
                        .readTree(
                                file.toFile()
                        );


        return objectMapper
                .writeValueAsString(
                        value
                )
                .getBytes(
                        StandardCharsets.UTF_8
                );
    }


    /*
     * =========================================================
     * SHA-256
     * =========================================================
     */

    private String sha256(
            byte[] content
    ) {

        try {

            return HexFormat
                    .of()
                    .formatHex(

                            MessageDigest
                                    .getInstance(
                                            "SHA-256"
                                    )
                                    .digest(
                                            content
                                    )
                    );

        }
        catch (Exception error) {

            throw new IllegalStateException(
                    "SHA-256 is unavailable",
                    error
            );
        }
    }


    /*
     * =========================================================
     * Manifest Path
     * =========================================================
     */

    private String manifestPath(
            String batchId
    ) {

        if (
                batchId == null
                        || !batchId.matches(
                        "^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$"
                )
        ) {

            throw new IllegalArgumentException(
                    "Invalid Top100 batchId"
            );
        }


        return "top100/batches/"
                + batchId
                + "/manifest.json";
    }


    /*
     * =========================================================
     * Instant 변환
     * =========================================================
     */

    private Instant instant(
            String primary,
            String fallback
    ) {

        for (
                String value
                : new String[]{
                        primary,
                        fallback
                }
        ) {

            if (value == null) {
                continue;
            }


            try {

                return Instant.parse(
                        value
                );

            }
            catch (Exception ignored) {

                /*
                 * 다음 후보 확인
                 */
            }
        }


        return Instant.EPOCH;
    }


    /*
     * =========================================================
     * GitHub Publisher 활성 여부
     * =========================================================
     */

    private boolean isEnabled() {

        return properties
                .getGithub()
                .isEnabled()

                && properties
                .getGithub()
                .getDatabase()
                .isEnabled();
    }


    /*
     * =========================================================
     * GitHub 오류 발생 시 재시도 시각
     * =========================================================
     */

    private Instant calculateBlockedUntil(
            GithubRepositoryClient.GithubException error
    ) {

        Instant now =
                Instant.now();


        if (
                error.getRetryAfter()
                        != null
        ) {

            return now.plus(
                    error.getRetryAfter()
            );
        }


        return switch (
                error.getStatus()
        ) {

            case 401 ->
                    now.plus(
                            Duration.ofHours(1)
                    );

            case 403, 429 ->
                    now.plus(
                            Duration.ofMinutes(10)
                    );

            case 409, 422 ->
                    now.plus(
                            Duration.ofMinutes(1)
                    );

            default ->
                    now.plus(
                            Duration.ofMinutes(2)
                    );
        };
    }


    /*
     * =========================================================
     * Ready Batch
     * =========================================================
     */

    private record ReadyBatch(
            String batchId,
            Instant readyAt
    ) {
    }
}