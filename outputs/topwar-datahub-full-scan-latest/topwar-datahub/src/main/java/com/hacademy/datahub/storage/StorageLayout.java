package com.hacademy.datahub.storage;

import com.hacademy.datahub.config.DataHubProperties;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

@Component
public class StorageLayout {
    private final DataHubProperties properties;

    public StorageLayout(DataHubProperties properties) {
        this.properties = properties;
    }

    @PostConstruct
    public void initialize() throws IOException {
        Path root = root();
        for (String child : List.of("data", "runtime", "journal", "temp", "logs")) {
            Files.createDirectories(root.resolve(child));
        }
    }

    public Path root() { return properties.getStorage().getRoot().toAbsolutePath().normalize(); }
    public Path data() { return root().resolve("data"); }
    public Path runtime() { return root().resolve("runtime"); }
    public Path journal() { return root().resolve("journal"); }
    public Path backupRoot() { return properties.getStorage().getBackupRoot().toAbsolutePath().normalize(); }
}
