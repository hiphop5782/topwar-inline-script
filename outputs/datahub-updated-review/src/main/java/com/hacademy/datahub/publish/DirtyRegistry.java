package com.hacademy.datahub.publish;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.time.Instant;
import java.util.Collections;
import java.util.Set;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class DirtyRegistry {
    private final Set<String> dirty = ConcurrentHashMap.newKeySet();
    private final Map<String, Long> revisions = new ConcurrentHashMap<>();
    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;

    public DirtyRegistry(AtomicJsonStorage storage, ObjectMapper objectMapper) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    void restore() throws IOException {
        JsonNode state = storage.readRuntime("publish-state.json").orElse(null);
        if (state != null && state.path("dirty").isArray()) {
            state.path("dirty").forEach(value -> {
                if (!value.asString("").isBlank()) {
                    String dataset = value.asString();
                    dirty.add(dataset);
                    revisions.put(dataset, 1L);
                }
            });
        }
    }

    public synchronized void mark(String dataset) throws IOException {
        dirty.add(dataset);
        revisions.merge(dataset, 1L, Long::sum);
        persist();
    }

    /** 업로드가 진행되는 동안 새 데이터가 들어왔는지 구분하기 위한 버전. */
    public synchronized long revision(String dataset) {
        return revisions.getOrDefault(dataset, 0L);
    }

    /** 업로드 시작 후 변경되지 않은 경우에만 dirty를 해제한다. */
    public synchronized boolean clearIfUnchanged(String dataset, long expectedRevision) throws IOException {
        if (revision(dataset) != expectedRevision) return false;
        if (!dirty.remove(dataset)) return false;
        revisions.remove(dataset);
        persist();
        return true;
    }

    public Set<String> snapshot() {
        return Collections.unmodifiableSet(Set.copyOf(dirty));
    }

    private void persist() throws IOException {
        ObjectNode state = objectMapper.createObjectNode();
        state.put("updatedAt", Instant.now().toString());
        state.set("dirty", objectMapper.valueToTree(dirty.stream().sorted().toList()));
        storage.writeRuntime("publish-state.json", state);
    }
}