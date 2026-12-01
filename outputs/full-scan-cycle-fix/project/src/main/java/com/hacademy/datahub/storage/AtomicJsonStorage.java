package com.hacademy.datahub.storage;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

@Component
public class AtomicJsonStorage {
    private final ObjectMapper objectMapper;
    private final StorageLayout layout;
    private final ConcurrentHashMap<Path, ReentrantLock> locks = new ConcurrentHashMap<>();

    public AtomicJsonStorage(ObjectMapper objectMapper, StorageLayout layout) {
        this.objectMapper = objectMapper;
        this.layout = layout;
    }

    public Optional<JsonNode> readData(String relativePath) throws IOException {
        Path target = resolveData(relativePath);
        ReentrantLock lock = lockFor(target);
        lock.lock();
        try {
            if (!Files.exists(target)) return Optional.empty();
            return Optional.of(objectMapper.readTree(target.toFile()));
        } finally {
            lock.unlock();
        }
    }

    public void writeData(String relativePath, JsonNode value) throws IOException {
        write(resolveData(relativePath), value);
    }

    public void writeRuntime(String relativePath, JsonNode value) throws IOException {
        Path target = safeResolve(layout.runtime(), relativePath);
        write(target, value);
    }

    public Optional<JsonNode> readRuntime(String relativePath) throws IOException {
        Path target = safeResolve(layout.runtime(), relativePath);
        ReentrantLock lock = lockFor(target);
        lock.lock();
        try {
            if (!Files.exists(target)) return Optional.empty();
            return Optional.of(objectMapper.readTree(target.toFile()));
        } finally {
            lock.unlock();
        }
    }

    private void write(Path target, JsonNode value) throws IOException {
        ReentrantLock lock = lockFor(target);
        lock.lock();
        Path temporary = null;
        try {
            Files.createDirectories(target.getParent());
            temporary = Files.createTempFile(target.getParent(), target.getFileName().toString(), ".tmp");
            objectMapper.writeValue(temporary.toFile(), value);
            try {
                Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } finally {
            if (temporary != null) Files.deleteIfExists(temporary);
            lock.unlock();
        }
    }

    private Path resolveData(String relativePath) {
        return safeResolve(layout.data(), relativePath);
    }

    private Path safeResolve(Path base, String relativePath) {
        Path normalizedBase = base.toAbsolutePath().normalize();
        Path target = normalizedBase.resolve(relativePath).normalize();
        if (!target.startsWith(normalizedBase)) throw new IllegalArgumentException("Invalid storage path");
        return target;
    }

    private ReentrantLock lockFor(Path path) {
        return locks.computeIfAbsent(path.toAbsolutePath().normalize(), ignored -> new ReentrantLock());
    }
}
