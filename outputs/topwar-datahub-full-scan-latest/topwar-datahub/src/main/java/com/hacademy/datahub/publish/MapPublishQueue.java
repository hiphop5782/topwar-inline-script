package com.hacademy.datahub.publish;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.storage.StorageLayout;

import jakarta.annotation.PostConstruct;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
public class MapPublishQueue {
    private static final String STATE_FILE = "map-publish-state.json";

    private final AtomicJsonStorage storage;
    private final StorageLayout layout;
    private final ObjectMapper objectMapper;
    private final Map<Long, PendingItem> pending = new LinkedHashMap<>();
    private final Map<Long, String> publishedHashes = new LinkedHashMap<>();

    private Instant firstPendingAt;
    private Instant lastInputAt;
    private long nextVersion = 1;

    public MapPublishQueue(AtomicJsonStorage storage, StorageLayout layout, ObjectMapper objectMapper) {
        this.storage = storage;
        this.layout = layout;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public synchronized void load() throws IOException {
        JsonNode root = storage.readRuntime(STATE_FILE).orElse(null);
        if (root == null || !root.isObject()) return;

        firstPendingAt = instantOrNull(root.path("firstPendingAt").stringValue(null));
        lastInputAt = instantOrNull(root.path("lastInputAt").stringValue(null));
        nextVersion = Math.max(1, root.path("nextVersion").asLong(1));

        JsonNode pendingNode = root.path("pending");
        if (pendingNode.isObject()) {
            pendingNode.properties().forEach(entry -> {
                try {
                    long serverId = Long.parseLong(entry.getKey());
                    JsonNode value = entry.getValue();
                    pending.put(serverId, new PendingItem(
                            serverId,
                            value.path("version").asLong(),
                            instantOrNull(value.path("receivedAt").asText(null))
                    ));
                } catch (RuntimeException ignored) {
                    // 손상된 한 항목만 건너뛴다.
                }
            });
        }

        JsonNode hashesNode = root.path("publishedHashes");
        if (hashesNode.isObject()) {
            hashesNode.properties().forEach(entry -> {
                try {
                    publishedHashes.put(Long.parseLong(entry.getKey()), entry.getValue().asText());
                } catch (RuntimeException ignored) {
                    // 손상된 한 항목만 건너뛴다.
                }
            });
        }

        if (pending.isEmpty()) firstPendingAt = null;
    }

    public synchronized void markChanged(long serverId) throws IOException {
        if (serverId <= 0) throw new IllegalArgumentException("Invalid map serverId");
        Instant now = Instant.now();
        if (pending.isEmpty()) firstPendingAt = now;
        lastInputAt = now;
        pending.put(serverId, new PendingItem(serverId, nextVersion++, now));
        persist();
    }

    public synchronized List<SnapshotItem> snapshot(int maximumFiles) {
        int limit = Math.max(1, maximumFiles);
        return pending.values().stream()
                .sorted(Comparator.comparingLong(PendingItem::serverId))
                .limit(limit)
                .map(item -> new SnapshotItem(
                        item.serverId(),
                        item.version(),
                        dataFile(item.serverId()),
                        publishedHashes.get(item.serverId())
                ))
                .toList();
    }

    public synchronized void acknowledge(List<SnapshotItem> uploaded,
                                         Map<Long, String> successfullyPublishedHashes) throws IOException {
        for (SnapshotItem item : uploaded) {
            PendingItem current = pending.get(item.serverId());
            if (current != null && current.version() == item.version()) {
                pending.remove(item.serverId());
            }
        }
        publishedHashes.putAll(successfullyPublishedHashes);

        if (pending.isEmpty()) {
            firstPendingAt = null;
            lastInputAt = null;
        } else {
            firstPendingAt = pending.values().stream()
                    .map(PendingItem::receivedAt)
                    .filter(value -> value != null)
                    .min(Instant::compareTo)
                    .orElse(Instant.now());
        }
        persist();
    }

    public synchronized QueueStatus status() {
        return new QueueStatus(pending.size(), firstPendingAt, lastInputAt);
    }

    private Path dataFile(long serverId) {
        return layout.data().resolve("map/servers/" + serverId + ".json").normalize();
    }

    private void persist() throws IOException {
        ObjectNode root = objectMapper.createObjectNode();
        if (firstPendingAt != null) root.put("firstPendingAt", firstPendingAt.toString());
        if (lastInputAt != null) root.put("lastInputAt", lastInputAt.toString());
        root.put("nextVersion", nextVersion);

        ObjectNode pendingNode = objectMapper.createObjectNode();
        for (PendingItem item : pending.values()) {
            ObjectNode value = objectMapper.createObjectNode();
            value.put("version", item.version());
            if (item.receivedAt() != null) value.put("receivedAt", item.receivedAt().toString());
            pendingNode.set(String.valueOf(item.serverId()), value);
        }
        root.set("pending", pendingNode);

        ObjectNode hashesNode = objectMapper.createObjectNode();
        publishedHashes.forEach((serverId, hash) -> hashesNode.put(String.valueOf(serverId), hash));
        root.set("publishedHashes", hashesNode);
        storage.writeRuntime(STATE_FILE, root);
    }

    private Instant instantOrNull(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Instant.parse(value);
        } catch (Exception ignored) {
            return null;
        }
    }

    private record PendingItem(long serverId, long version, Instant receivedAt) {}

    public record SnapshotItem(long serverId, long version, Path file, String publishedHash) {}

    public record QueueStatus(int pendingServers, Instant firstPendingAt, Instant lastInputAt) {}
}
