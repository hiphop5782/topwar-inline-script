package com.hacademy.datahub.top100;

import java.io.IOException;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.stereotype.Service;

import com.hacademy.datahub.storage.AtomicJsonStorage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class Top100BatchService {
    private static final Pattern SAFE_BATCH_ID =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$");

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;

    public Top100BatchService(AtomicJsonStorage storage, ObjectMapper objectMapper) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    public synchronized BatchResult acceptServer(JsonNode payload) throws IOException {
        Top100BatchMetadata metadata = Top100BatchMetadata.from(payload);
        long serverId = requiredServerId(payload);
        Instant now = Instant.now();

        String basePath = batchPath(metadata.batchId());
        String manifestPath = basePath + "/manifest.json";
        ObjectNode manifest = readOrCreateManifest(manifestPath, metadata, now);

        int expectedServers = manifest.path("expectedServers").intValue(metadata.batchTotal());
        if (expectedServers != metadata.batchTotal()) {
            throw new IllegalArgumentException(
                    "Top100 batchTotal does not match the existing batch: expected "
                            + expectedServers + ", received " + metadata.batchTotal()
            );
        }

        // 같은 서버의 재전송은 최신 데이터로 안전하게 덮어쓴다.
        storage.writeData(basePath + "/servers/" + serverId + ".json", payload);

        Set<Long> receivedServers = readServerIds(manifest.path("receivedServers"));
        boolean newlyAccepted = receivedServers.add(serverId);

        manifest.put("lastReceivedAt", now.toString());
        manifest.put("lastBatchIndex", metadata.batchIndex());
        manifest.put("receivedCount", receivedServers.size());
        manifest.set("receivedServers", toArray(receivedServers));

        if (metadata.isFinalItem()) {
            manifest.put("completionRequested", true);
            manifest.put("completionRequestedAt", now.toString());
        }

        boolean completionRequested =
                manifest.path("completionRequested").booleanValue(false);
        boolean ready = completionRequested && receivedServers.size() >= expectedServers;
        manifest.put("ready", ready);
        if (ready && manifest.path("readyAt").isMissingNode()) {
            manifest.put("readyAt", now.toString());
        }

        storage.writeData(manifestPath, manifest);

        return new BatchResult(
                metadata.batchId(),
                serverId,
                newlyAccepted,
                expectedServers,
                receivedServers.size(),
                completionRequested,
                ready
        );
    }

    public synchronized BatchResult requestCompletion(String batchId,
                                                      Integer suppliedExpectedServers)
            throws IOException {
        String safeBatchId = validateBatchId(batchId);
        String manifestPath = batchPath(safeBatchId) + "/manifest.json";
        ObjectNode manifest = storage.readData(manifestPath)
                .filter(JsonNode::isObject)
                .map(node -> (ObjectNode) node.deepCopy())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Top100 batch does not exist: " + safeBatchId
                ));

        int existingExpected = manifest.path("expectedServers").intValue(0);
        int expectedServers = suppliedExpectedServers == null
                ? existingExpected
                : suppliedExpectedServers;
        if (expectedServers < 1 || expectedServers > 10_000) {
            throw new IllegalArgumentException("expectedServers must be between 1 and 10000");
        }
        if (existingExpected > 0 && existingExpected != expectedServers) {
            throw new IllegalArgumentException(
                    "expectedServers does not match the existing batch: " + existingExpected
            );
        }

        Set<Long> receivedServers = readServerIds(manifest.path("receivedServers"));
        Instant now = Instant.now();
        boolean ready = receivedServers.size() >= expectedServers;

        manifest.put("expectedServers", expectedServers);
        manifest.put("completionRequested", true);
        manifest.put("completionRequestedAt", now.toString());
        manifest.put("receivedCount", receivedServers.size());
        manifest.put("ready", ready);
        if (ready && manifest.path("readyAt").isMissingNode()) {
            manifest.put("readyAt", now.toString());
        }
        storage.writeData(manifestPath, manifest);

        return new BatchResult(
                safeBatchId,
                0,
                false,
                expectedServers,
                receivedServers.size(),
                true,
                ready
        );
    }

    public synchronized JsonNode manifest(String batchId) throws IOException {
        String safeBatchId = validateBatchId(batchId);
        return storage.readData(batchPath(safeBatchId) + "/manifest.json")
                .orElseThrow(() -> new IllegalArgumentException(
                        "Top100 batch does not exist: " + safeBatchId
                ));
    }

    private ObjectNode readOrCreateManifest(String manifestPath,
                                            Top100BatchMetadata metadata,
                                            Instant now) throws IOException {
        JsonNode existing = storage.readData(manifestPath).orElse(null);
        if (existing != null) {
            if (!existing.isObject()) {
                throw new IOException("Top100 manifest is not a JSON object: " + manifestPath);
            }
            return (ObjectNode) existing.deepCopy();
        }

        ObjectNode manifest = objectMapper.createObjectNode();
        manifest.put("batchId", metadata.batchId());
        manifest.put("expectedServers", metadata.batchTotal());
        manifest.put("receivedCount", 0);
        manifest.set("receivedServers", objectMapper.createArrayNode());
        manifest.put("completionRequested", false);
        manifest.put("ready", false);
        manifest.put("published", false);
        manifest.put("createdAt", now.toString());
        manifest.put("lastReceivedAt", now.toString());
        return manifest;
    }

    private long requiredServerId(JsonNode payload) {
        for (String field : new String[]{"serverId", "serverNumber", "server"}) {
            JsonNode value = payload.get(field);
            if (value != null && value.isIntegralNumber() && value.longValue() > 0) {
                return value.longValue();
            }
        }
        throw new IllegalArgumentException("Top100 serverId is required");
    }

    private Set<Long> readServerIds(JsonNode value) {
        Set<Long> result = new LinkedHashSet<>();
        if (!value.isArray()) return result;
        for (JsonNode item : value) {
            if (item.isIntegralNumber() && item.longValue() > 0) {
                result.add(item.longValue());
            }
        }
        return result;
    }

    private ArrayNode toArray(Set<Long> serverIds) {
        ArrayNode result = objectMapper.createArrayNode();
        serverIds.stream().sorted().forEach(result::add);
        return result;
    }

    private String batchPath(String batchId) {
        return "top100/batches/" + validateBatchId(batchId);
    }

    private String validateBatchId(String batchId) {
        String value = batchId == null ? "" : batchId.trim();
        if (!SAFE_BATCH_ID.matcher(value).matches()) {
            throw new IllegalArgumentException("Invalid Top100 batchId");
        }
        return value;
    }

    public record BatchResult(
            String batchId,
            long serverId,
            boolean newlyAccepted,
            int expectedServers,
            int receivedServers,
            boolean completionRequested,
            boolean ready
    ) {}
}
