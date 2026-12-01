package com.hacademy.datahub.publish;

import com.hacademy.datahub.config.DataHubProperties;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Component
public class MapGithubPublisher {
    private static final Logger log =
            LoggerFactory.getLogger(MapGithubPublisher.class);

    /**
     * 이 크기 이하의 파일은 기존처럼 하나의 JSON 파일로 게시한다.
     */
    private static final int LARGE_FILE_THRESHOLD =
            8 * 1024 * 1024;

    /**
     * 대용량 파일은 약 6MB 단위로 분할한다.
     *
     * GitHub Blob API 전송 시 Base64 인코딩으로 요청 크기가 약 33% 증가하므로
     * 원본 조각을 6MB 정도로 제한한다.
     */
    private static final int CHUNK_SIZE =
            6 * 1024 * 1024;

    private final DataHubProperties properties;
    private final MapPublishQueue queue;
    private final GithubRepositoryClient github;
    private final ObjectMapper objectMapper;

    private Instant blockedUntil = Instant.EPOCH;
    private boolean publishing;

    public MapGithubPublisher(
            DataHubProperties properties,
            MapPublishQueue queue,
            GithubRepositoryClient github,
            ObjectMapper objectMapper
    ) {
        this.properties = properties;
        this.queue = queue;
        this.github = github;
        this.objectMapper = objectMapper;
    }

    @Scheduled(fixedDelay = 5000)
    public synchronized void publishWhenReady() {
        if (publishing || !isEnabled()) {
            return;
        }

        Instant now = Instant.now();
        if (now.isBefore(blockedUntil)) {
            return;
        }

        DataHubProperties.MapPublish settings = mapSettings();
        MapPublishQueue.QueueStatus status = queue.status();

        if (status.pendingServers() == 0
                || !shouldPublish(status, settings, now)) {
            return;
        }

        publishing = true;

        try {
            publish(settings);
        } catch (GithubRepositoryClient.GithubException error) {
            blockedUntil = calculateBlockedUntil(error, now);

            log.error(
                    "Map GitHub publish failed (status={}, retryAt={}): {}",
                    error.getStatus(),
                    blockedUntil,
                    error.getMessage()
            );
        } catch (Exception error) {
            blockedUntil = now.plus(Duration.ofMinutes(1));

            log.error(
                    "Map GitHub publish failed; pending data was preserved",
                    error
            );
        } finally {
            publishing = false;
        }
    }

    public synchronized boolean publishNow() {
        if (publishing
                || !isEnabled()
                || queue.status().pendingServers() == 0) {
            return false;
        }

        publishing = true;

        try {
            publish(mapSettings());
            return true;
        } catch (Exception error) {
            log.error(
                    "Manual map GitHub publish failed; pending data was preserved",
                    error
            );
            return false;
        } finally {
            publishing = false;
        }
    }

    private void publish(DataHubProperties.MapPublish settings)
            throws IOException, InterruptedException {
        DataHubProperties.Database database =
                properties.getGithub().getDatabase();

        List<MapPublishQueue.SnapshotItem> snapshot =
                queue.snapshot(settings.getMaximumFilesPerCommit());

        if (snapshot.isEmpty()) {
            return;
        }

        List<GithubRepositoryClient.CommitFile> changedFiles =
                new ArrayList<>();

        Map<Long, String> confirmedHashes =
                new LinkedHashMap<>();

        for (MapPublishQueue.SnapshotItem item : snapshot) {
            if (!Files.isRegularFile(item.file())) {
                throw new IOException(
                        "Map source file does not exist: " + item.file()
                );
            }

            byte[] normalizedJson = normalizedJson(item.file());
            String hash = sha256(normalizedJson);

            confirmedHashes.put(item.serverId(), hash);

            if (hash.equals(item.publishedHash())) {
                continue;
            }

            String remotePath = joinPath(
                    settings.getRemotePath(),
                    item.serverId() + ".json"
            );

            List<GithubRepositoryClient.CommitFile> serverFiles =
                    createCommitFiles(remotePath, normalizedJson);

            changedFiles.addAll(serverFiles);
        }

        if (!changedFiles.isEmpty()) {
            long totalBytes = changedFiles.stream()
                    .mapToLong(file -> file.content().length)
                    .sum();

            log.info(
                    "Publishing map batch: snapshotServers={}, commitFiles={}, rawBytes={}",
                    snapshot.size(),
                    changedFiles.size(),
                    totalBytes
            );

            for (GithubRepositoryClient.CommitFile file : changedFiles) {
                log.info(
                        "Map commit file: path={}, rawBytes={}",
                        file.path(),
                        file.content().length
                );
            }

            GithubRepositoryClient.CommitResult result =
                    github.commitFiles(
                            database.getOwner(),
                            database.getRepository(),
                            database.getBranch(),
                            "Publish "
                                    + snapshot.size()
                                    + " map server(s) from topwar-datahub",
                            changedFiles
                    );

            log.info(
                    "Published {} map commit file(s) for {} server(s), commit={}",
                    result.fileCount(),
                    snapshot.size(),
                    result.commitSha()
            );
        } else {
            log.info(
                    "Skipped map GitHub commit because all {} pending server(s) were unchanged",
                    snapshot.size()
            );
        }

        /*
         * GitHub 커밋이 성공했거나 모든 파일이 동일할 때만
         * 해당 snapshot을 대기열에서 제거한다.
         */
        queue.acknowledge(snapshot, confirmedHashes);
        blockedUntil = Instant.EPOCH;
    }

    /**
     * 일반 파일은 기존처럼 하나의 JSON 파일을 반환한다.
     *
     * 대용량 파일은 여러 .json.part 파일로 분할하고,
     * 원래 JSON 경로에는 조각 목록이 들어 있는 manifest를 저장한다.
     */
    private List<GithubRepositoryClient.CommitFile> createCommitFiles(
            String remotePath,
            byte[] content
    ) throws IOException {
        if (content.length <= LARGE_FILE_THRESHOLD) {
            return List.of(
                    new GithubRepositoryClient.CommitFile(
                            remotePath,
                            content
                    )
            );
        }

        List<GithubRepositoryClient.CommitFile> files =
                new ArrayList<>();

        List<String> partPaths =
                new ArrayList<>();

        String basePath = removeJsonExtension(remotePath);

        int offset = 0;
        int partNumber = 1;

        while (offset < content.length) {
            int end = Math.min(
                    offset + CHUNK_SIZE,
                    content.length
            );

            /*
             * UTF-8 문자의 중간에서 잘리지 않도록 조각 끝 위치를 조정한다.
             *
             * UTF-8 continuation byte는 상위 비트가 10xxxxxx 형태다.
             */
            if (end < content.length) {
                while (end > offset
                        && (content[end] & 0xC0) == 0x80) {
                    end--;
                }
            }

            if (end <= offset) {
                throw new IOException(
                        "Unable to split UTF-8 map file: " + remotePath
                );
            }

            String partPath = String.format(
                    "%s/part-%04d.json.part",
                    basePath,
                    partNumber
            );

            byte[] partContent =
                    Arrays.copyOfRange(content, offset, end);

            files.add(
                    new GithubRepositoryClient.CommitFile(
                            partPath,
                            partContent
                    )
            );

            partPaths.add(partPath);

            offset = end;
            partNumber++;
        }

        ObjectNode manifest = objectMapper.createObjectNode();

        manifest.put("_datahubChunked", true);
        manifest.put("version", 1);
        manifest.put("encoding", "utf-8");
        manifest.put("originalBytes", content.length);
        manifest.put("partCount", partPaths.size());
        manifest.put("sha256", sha256(content));

        ArrayNode parts = manifest.putArray("parts");

        for (String partPath : partPaths) {
            parts.add(partPath);
        }

        byte[] manifestContent =
                objectMapper.writeValueAsBytes(manifest);

        /*
         * 원래 serverId.json 위치에는 manifest를 저장한다.
         *
         * 앞에 추가하는 이유는 GitHub tree에 모든 파일이 포함되기만 하면
         * 실제 순서는 중요하지 않지만 로그에서 manifest를 먼저 확인하기 쉽기 때문이다.
         */
        files.add(
                0,
                new GithubRepositoryClient.CommitFile(
                        remotePath,
                        manifestContent
                )
        );

        log.info(
                "Split large map file: path={}, originalBytes={}, parts={}, chunkSize={}",
                remotePath,
                content.length,
                partPaths.size(),
                CHUNK_SIZE
        );

        return files;
    }

    private String removeJsonExtension(String path) {
        if (path != null && path.endsWith(".json")) {
            return path.substring(
                    0,
                    path.length() - ".json".length()
            );
        }

        return path;
    }

    private boolean shouldPublish(
            MapPublishQueue.QueueStatus status,
            DataHubProperties.MapPublish settings,
            Instant now
    ) {
        boolean intervalReached =
                status.firstPendingAt() != null
                        && !now.isBefore(
                                status.firstPendingAt()
                                        .plus(settings.getPublishInterval())
                        );

        boolean idleReached =
                status.lastInputAt() != null
                        && !now.isBefore(
                                status.lastInputAt()
                                        .plus(settings.getIdleFlushDelay())
                        );

        return intervalReached || idleReached;
    }

    private boolean isEnabled() {
        DataHubProperties.Github githubSettings =
                properties.getGithub();

        return githubSettings.isEnabled()
                && githubSettings.getDatabase().isEnabled();
    }

    private DataHubProperties.MapPublish mapSettings() {
        return properties
                .getGithub()
                .getDatabase()
                .getMap();
    }

    private byte[] normalizedJson(java.nio.file.Path file)
            throws IOException {
        JsonNode value =
                objectMapper.readTree(file.toFile());

        return objectMapper
                .writeValueAsString(value)
                .getBytes(StandardCharsets.UTF_8);
    }

    private String sha256(byte[] content) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest
                            .getInstance("SHA-256")
                            .digest(content)
            );
        } catch (Exception error) {
            throw new IllegalStateException(
                    "SHA-256 is unavailable",
                    error
            );
        }
    }

    private String joinPath(
            String directory,
            String fileName
    ) {
        String cleanDirectory =
                directory == null
                        ? ""
                        : directory
                                .replace('\\', '/')
                                .replaceAll("^/+|/+$", "");

        if (cleanDirectory.isBlank()) {
            return fileName;
        }

        return cleanDirectory + "/" + fileName;
    }

    private Instant calculateBlockedUntil(
            GithubRepositoryClient.GithubException error,
            Instant now
    ) {
        if (error.getRetryAfter() != null) {
            return now.plus(error.getRetryAfter());
        }

        return switch (error.getStatus()) {
            case 401 ->
                    now.plus(Duration.ofHours(1));

            case 403, 429 ->
                    now.plus(Duration.ofMinutes(10));

            case 409, 422 ->
                    now.plus(Duration.ofMinutes(1));

            default ->
                    now.plus(Duration.ofMinutes(2));
        };
    }
}