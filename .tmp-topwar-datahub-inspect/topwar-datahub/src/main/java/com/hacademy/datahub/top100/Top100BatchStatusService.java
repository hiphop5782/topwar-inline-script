package com.hacademy.datahub.top100;

import com.hacademy.datahub.storage.StorageLayout;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

@Service
public class Top100BatchStatusService {
    private final StorageLayout layout;
    private final ObjectMapper objectMapper;

    public Top100BatchStatusService(StorageLayout layout, ObjectMapper objectMapper) {
        this.layout = layout;
        this.objectMapper = objectMapper;
    }

    public StatusSummary status() {
        try {
            List<BatchStatus> batches = readBatches();
            Optional<BatchStatus> latest = batches.stream()
                    .max(Comparator.comparing(BatchStatus::lastReceivedAt));

            long readyCount = batches.stream()
                    .filter(BatchStatus::ready)
                    .filter(batch -> !batch.published())
                    .count();
            long collectingCount = batches.stream()
                    .filter(batch -> !batch.ready())
                    .filter(batch -> !batch.published())
                    .count();

            return new StatusSummary(
                    true,
                    batches.size(),
                    collectingCount,
                    readyCount,
                    latest.orElse(null),
                    null
            );
        } catch (Exception error) {
            return new StatusSummary(false, 0, 0, 0, null, error.getMessage());
        }
    }

    private List<BatchStatus> readBatches() throws IOException {
        Path directory = layout.data().resolve("top100/batches").normalize();
        if (!directory.startsWith(layout.data()) || !Files.isDirectory(directory)) {
            return List.of();
        }

        List<BatchStatus> result = new ArrayList<>();
        try (Stream<Path> paths = Files.list(directory)) {
            for (Path batchDirectory : paths.filter(Files::isDirectory).toList()) {
                Path manifestFile = batchDirectory.resolve("manifest.json");
                if (!Files.isRegularFile(manifestFile)) continue;

                JsonNode manifest = objectMapper.readTree(manifestFile.toFile());
                if (!manifest.isObject()) continue;

                String batchId = manifest.path("batchId")
                        .stringValue(batchDirectory.getFileName().toString());
                Instant lastReceivedAt = instant(
                        manifest.path("lastReceivedAt").stringValue(null),
                        manifest.path("createdAt").stringValue(null)
                );

                result.add(new BatchStatus(
                        batchId,
                        manifest.path("expectedServers").intValue(0),
                        manifest.path("receivedCount").intValue(0),
                        manifest.path("completionRequested").booleanValue(false),
                        manifest.path("ready").booleanValue(false),
                        manifest.path("projected").booleanValue(false),
                        manifest.path("historyCreated").booleanValue(false),
                        manifest.path("published").booleanValue(false),
                        manifest.path("publishedFileCount").intValue(0),
                        manifest.path("githubCommitSha").stringValue(null),
                        lastReceivedAt,
                        instantOrNull(manifest.path("readyAt").stringValue(null)),
                        instantOrNull(manifest.path("publishedAt").stringValue(null))
                ));
            }
        }
        return result;
    }

    private Instant instant(String primary, String fallback) {
        Instant value = instantOrNull(primary);
        if (value != null) return value;
        value = instantOrNull(fallback);
        return value == null ? Instant.EPOCH : value;
    }

    private Instant instantOrNull(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Instant.parse(value);
        } catch (Exception ignored) {
            return null;
        }
    }

    public record StatusSummary(
            boolean ok,
            int totalBatches,
            long collectingBatches,
            long readyToPublishBatches,
            BatchStatus latestBatch,
            String error
    ) {}

    public record BatchStatus(
            String batchId,
            int expectedServers,
            int receivedServers,
            boolean completionRequested,
            boolean ready,
            boolean projected,
            boolean historyCreated,
            boolean published,
            int publishedFileCount,
            String githubCommitSha,
            Instant lastReceivedAt,
            Instant readyAt,
            Instant publishedAt
    ) {}
}
