package com.hacademy.datahub.storage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.concurrent.locks.ReentrantLock;

@Component
public class EventJournal {
    private final ObjectMapper objectMapper;
    private final StorageLayout layout;
    private final ReentrantLock lock = new ReentrantLock();

    public EventJournal(ObjectMapper objectMapper, StorageLayout layout) {
        this.objectMapper = objectMapper;
        this.layout = layout;
    }

    public void append(String type, String scannerId, String requestId, JsonNode payload) throws IOException {
        ObjectNode row = objectMapper.createObjectNode();
        row.put("receivedAt", Instant.now().toString());
        row.put("type", type);
        row.put("scannerId", scannerId);
        row.put("requestId", requestId);
        row.set("payload", payload);
        Path file = layout.journal().resolve(LocalDate.now(ZoneOffset.UTC) + ".ndjson");
        lock.lock();
        try {
            Files.createDirectories(file.getParent());
            Files.writeString(file, objectMapper.writeValueAsString(row) + System.lineSeparator(),
                    StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } finally {
            lock.unlock();
        }
    }
}
